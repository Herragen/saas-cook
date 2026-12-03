import {
	bootstrap,
	publishAuthorization,
	switchAuthorization,
	upgradeAuthorization,
} from "@saas-cook/authz/commands";
import {
	RuntimeConfigurationError,
	readAuthorizationCommandEnv,
	readMigrationEnv,
	readOperatorCommandEnv,
} from "@saas-cook/config/server";
import { MigrationError, runMigrations } from "@saas-cook/db/migrate";
import { enqueueIdentityEmail } from "@saas-cook/email";
import { initializeObservability, logEvent } from "@saas-cook/observability";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { runOwnerCommand } from "../phase2/owner-command";
import { migrationFailure } from "./migration-diagnostics";

const mode = process.argv[2];
const modes = [
	"migrate",
	"bootstrap",
	"authz-publish",
	"authz-upgrade",
	"authz-switch",
	"owner-recovery",
	"security-deactivate",
];
if (!mode || !modes.includes(mode)) {
	process.stderr.write(
		"Usage: command <migrate|bootstrap|authz-publish|authz-upgrade|authz-switch|owner-recovery|security-deactivate> [--approval path] [--help]\n",
	);
	process.exitCode = 2;
} else if (process.argv.includes("--help")) {
	process.stdout.write(
		`${mode}: ${mode === "migrate" ? "Apply reviewed SQL and provision the queue with MIGRATION_DATABASE_URL." : "Validate the independent installation epoch and pinned authorization model using dedicated command credentials. Bootstrap initializes a fresh installation, resumes interrupted initialization, or reports an already completed matching installation."}\n`,
	);
} else if (mode === "owner-recovery" || mode === "security-deactivate") {
	let applicationPool: Pool | undefined;
	let controlPool: Pool | undefined;
	try {
		const env = readOperatorCommandEnv();
		const approvalFile = process.argv[process.argv.indexOf("--approval") + 1];
		if (!process.argv.includes("--approval") || !approvalFile)
			throw new Error("Signed approval file required");
		applicationPool = new Pool({
			connectionString: env.DATABASE_URL,
			max: 2,
			connectionTimeoutMillis: 5000,
		});
		controlPool = new Pool({
			connectionString: env.CONTROL_ADMIN_DATABASE_URL,
			max: 2,
			connectionTimeoutMillis: 5000,
		});
		await runOwnerCommand({
			mode,
			approvalFile,
			publicKey: env.OWNER_RECOVERY_PUBLIC_KEY,
			applicationPool,
			controlPool,
			installationId: env.INSTALLATION_ID,
			openfgaUrl: env.OPENFGA_API_URL,
			backend: env.AUTHORIZATION_BACKEND,
			async notify(client, notification) {
				await enqueueIdentityEmail(client, {
					secret: env.AUTH_SECRET,
					to: notification.email,
					kind: notification.kind,
					locale: "en",
					url: new URL(
						`/en/organizations/${notification.organizationId}`,
						env.APP_ORIGIN,
					).href,
					expiresAt: notification.expiresAt,
				});
			},
		});
		process.stdout.write(`${mode} completed.\n`);
	} catch {
		process.stderr.write(
			`${mode} failed; verify the signed independent approval, fresh MFA, capacity and authorization readiness.\n`,
		);
		process.exitCode = 1;
	} finally {
		await Promise.all([applicationPool?.end(), controlPool?.end()]);
	}
} else if (mode !== "migrate") {
	let applicationPool: Pool | undefined;
	let controlPool: Pool | undefined;
	try {
		const to = process.argv[process.argv.indexOf("--to") + 1] as
			| "rbac"
			| "openfga";
		const env = readAuthorizationCommandEnv(
			process.env,
			mode === "authz-switch" ? to : undefined,
		);
		applicationPool = new Pool({
			connectionString: env.MIGRATION_DATABASE_URL,
			max: 1,
			connectionTimeoutMillis: 5000,
		});
		const colocatedControl = !env.CONTROL_ADMIN_DATABASE_URL;
		controlPool = new Pool({
			connectionString:
				env.CONTROL_ADMIN_DATABASE_URL ?? env.MIGRATION_DATABASE_URL,
			max: 2,
			connectionTimeoutMillis: 5000,
		});
		const command =
			mode === "bootstrap"
				? bootstrap
				: mode === "authz-upgrade"
					? upgradeAuthorization
					: publishAuthorization;
		const result =
			mode === "authz-switch"
				? await switchAuthorization({
						applicationPool,
						controlPool,
						colocatedControl,
						installationId: env.INSTALLATION_ID,
						backend: env.AUTHORIZATION_BACKEND,
						openfgaUrl: env.OPENFGA_API_URL,
						to,
						dryRun: process.argv.includes("--dry-run"),
						isolationEvidence: process.argv.includes("--isolation-evidence")
							? process.argv[process.argv.indexOf("--isolation-evidence") + 1]
							: undefined,
					})
				: await command({
						applicationPool,
						controlPool,
						colocatedControl,
						installationId: env.INSTALLATION_ID,
						openfgaUrl: env.OPENFGA_API_URL,
						backend: env.AUTHORIZATION_BACKEND,
					});
		process.stdout.write(
			result === "already-completed"
				? "Bootstrap already completed successfully; nothing to do.\n"
				: `${mode} completed.\n`,
		);
	} catch {
		process.stderr.write(
			`${mode} failed; verify independent readiness, configuration and initialization state. Existing or restored data cannot be initialized as fresh.\n`,
		);
		process.exitCode = 1;
	} finally {
		await Promise.all([applicationPool?.end(), controlPool?.end()]);
	}
} else {
	let operation = "configuration";
	try {
		const env = readMigrationEnv();
		operation = "logging";
		initializeObservability("command");
		operation = "schema";
		await runMigrations({
			databaseUrl: env.MIGRATION_DATABASE_URL,
			migrationsFolder: process.env.MIGRATIONS_DIR,
		});
		operation = "queue_start";
		const boss = new PgBoss({
			connectionString: env.MIGRATION_DATABASE_URL,
			migrate: true,
			createSchema: false,
			supervise: false,
			schedule: false,
		});
		boss.on("error", (error) => {
			logEvent("migration.queue_failed", {
				service: "command",
				operation,
				status: migrationFailure(error).status,
			});
		});
		try {
			await boss.start();
			operation = "queue_create";
			await boss.createQueue("runtime-probe", {
				retryLimit: 3,
				retryDelay: 1,
				expireInSeconds: 30,
			});
		} catch (error) {
			// Keep the original startup or provisioning failure if cleanup also fails.
			await boss.stop().catch(() => {});
			throw error;
		}
		operation = "queue_stop";
		await boss.stop();
		logEvent("migration.completed");
	} catch (error) {
		if (error instanceof RuntimeConfigurationError) {
			process.stderr.write(
				`Migration failed (configuration). ${error.message}\n`,
			);
		} else {
			const { detail } = migrationFailure(error);
			const step = error instanceof MigrationError ? error.step : operation;
			const location =
				error instanceof MigrationError ? error.location : undefined;
			const context = location
				? `${step}, journal entry ${location.journalEntry}, statement ${location.statement}`
				: step;
			process.stderr.write(`Migration failed (${context}). ${detail}\n`);
		}
		process.exitCode = 1;
	}
}
