import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Pool } from "pg";
import { afterEach, expect, it } from "vitest";
import { resourceFixture } from "../../../scripts/phase3/fixture";
import { withTenantTransaction } from "../../db/src/tenancy";
import { createTestInstallation } from "../../testing/src/installation";
import { evaluatePolicy, type PolicyCheck } from "./backend";
import { type AuthorizationBackend, getPublication } from "./control";
import { createAuthorizationService } from "./index";
import { switchAuthorization } from "./switch";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const action of cleanup.splice(0).reverse()) await action();
});

async function fixture(colocatedControl = false) {
	const f = await resourceFixture({ backend: "rbac", colocatedControl });
	cleanup.push(f.cleanup);
	const control = new Pool({ connectionString: f.installation.controlUrl });
	cleanup.push(() => control.end());
	const owner = await f.user(),
		member = await f.user();
	const org = (await f.organization(owner)).id;
	const membership = await f.member(owner, org, member);
	const project = await f.resources.createProject(owner, org, {
		name: "Preserved",
		slug: "preserved",
		primaryDomain: "preserved.example.test",
		operationKey: randomUUID(),
	});
	await f.resources.grant(owner, org, {
		resourceId: project.id,
		subject: { kind: "membership", id: membership },
		relation: "viewer",
		operationKey: randomUUID(),
	});
	const options = {
		applicationPool: f.app,
		controlPool: control,
		colocatedControl,
		installationId: f.installation.env.INSTALLATION_ID,
		openfgaUrl: f.installation.env.OPENFGA_API_URL,
		isolationEvidence: "synthetic-stopped-processes",
	};
	return { ...f, control, owner, member, org, project, options };
}

function runSwitch(
	installation: Awaited<ReturnType<typeof createTestInstallation>>,
	backend: AuthorizationBackend,
	to: AuthorizationBackend,
	...args: string[]
) {
	return promisify(execFile)(
		process.execPath,
		[
			"--import",
			"tsx",
			"scripts/phase1/command.ts",
			"authz-switch",
			"--to",
			to,
			...args,
		],
		{
			env: {
				PATH: process.env.PATH,
				NODE_ENV: "test",
				AUTHORIZATION_BACKEND: backend,
				INSTALLATION_ID: installation.env.INSTALLATION_ID,
				OPENFGA_API_URL:
					to === "openfga" ? installation.env.OPENFGA_API_URL : undefined,
				CONTROL_ADMIN_DATABASE_URL: installation.env.CONTROL_DATABASE_URL
					? installation.controlUrl
					: undefined,
				MIGRATION_DATABASE_URL: installation.migrationUrl,
			},
			timeout: 10_000,
		},
	);
}

it("exits with a failure when only the control database is reachable", async () => {
	const installation = await createTestInstallation({ backend: "rbac" });
	cleanup.push(installation.cleanup);
	await expect(
		promisify(execFile)(
			process.execPath,
			[
				"--import",
				"tsx",
				"scripts/phase1/command.ts",
				"authz-switch",
				"--to",
				"rbac",
				"--dry-run",
			],
			{
				env: {
					PATH: process.env.PATH,
					NODE_ENV: "test",
					AUTHORIZATION_BACKEND: "rbac",
					INSTALLATION_ID: installation.env.INSTALLATION_ID,
					CONTROL_ADMIN_DATABASE_URL: installation.controlUrl,
					MIGRATION_DATABASE_URL: "postgres://127.0.0.1:1/postgres",
				},
				timeout: 10_000,
			},
		),
	).rejects.toMatchObject({
		code: 1,
		killed: false,
		stderr: expect.stringContaining("authz-switch failed"),
	});
});

it.each([false, true])(
	"confirms a completed switch on retry with colocated control=%s",
	verifySwitchRetry,
);

async function verifySwitchRetry(colocatedControl: boolean) {
	const f = await fixture(colocatedControl);
	await expect(
		switchAuthorization({ ...f.options, backend: "openfga", to: "rbac" }),
	).rejects.toThrow("Independent authorization readiness required");
	const switchToOpenFga = () =>
		runSwitch(
			f.installation,
			"rbac",
			"openfga",
			"--isolation-evidence",
			f.options.isolationEvidence,
		);
	await expect(switchToOpenFga()).resolves.toMatchObject({
		stdout: "authz-switch completed.\n",
	});
	const snapshot = async () => ({
		publication: await getPublication(f.reader, f.options.installationId),
		receipts: (await f.control.query("SELECT * FROM control.backend_switches"))
			.rows,
		events: (
			await f.control.query("SELECT * FROM control.security_events ORDER BY id")
		).rows,
		revisions: (
			await f.app.query("SELECT * FROM tenancy.authorization_revisions")
		).rows,
	});
	const completed = await snapshot();
	expect(completed.publication).toMatchObject({
		backend: "openfga",
		generation: "2",
	});
	await expect(switchToOpenFga()).resolves.toMatchObject({
		stdout: "authz-switch completed.\n",
	});
	expect(await snapshot()).toEqual(completed);
	await f.app.query("UPDATE tenancy.authorization_revisions SET ready=false");
	await expect(
		switchAuthorization({ ...f.options, backend: "rbac", to: "openfga" }),
	).rejects.toThrow("Current sources require recovery or model upgrade");
}

it("switches both directions without changing grants, identities or recovery epoch and rejects stale runtime mode", async () => {
	const f = await fixture();
	const before = await getPublication(f.reader, f.options.installationId);
	const grants = (await f.app.query("SELECT * FROM tenancy.resource_grants"))
		.rows;
	const memberships = (
		await f.app.query("SELECT * FROM tenancy.memberships ORDER BY id")
	).rows;
	await expect(
		switchAuthorization({ ...f.options, to: "openfga", dryRun: true }),
	).resolves.toMatchObject({ generation: "2", dryRun: true });
	expect(await getPublication(f.reader, f.options.installationId)).toEqual(
		before,
	);
	await expect(
		switchAuthorization({
			...f.options,
			to: "openfga",
			openfgaUrl: "http://127.0.0.1:1",
		}),
	).rejects.toThrow();
	expect(await getPublication(f.reader, f.options.installationId)).toEqual(
		before,
	);
	await switchAuthorization({ ...f.options, to: "openfga" });
	const fga = await getPublication(
		f.reader,
		f.options.installationId,
		"openfga",
	);
	expect(fga).toMatchObject({ epoch: before.epoch, generation: "2" });
	await expect(
		f.resources.getProject(f.member, f.org, { id: f.project.id }),
	).rejects.toThrow();
	const authorization = createAuthorizationService({
		controlPool: f.reader,
		installationId: f.options.installationId,
		backend: "openfga",
		openfgaUrl: f.options.openfgaUrl,
	});
	await withTenantTransaction(f.web, f.org, [f.member.userId], false, (c) =>
		authorization.authorizeResource(
			c,
			f.member,
			f.org,
			{ type: "project", id: f.project.id },
			"read",
		),
	);
	// A common, independently bounded snapshot must produce identical decisions remotely and locally.
	for (const role of ["owner", "admin", "member", "billing"] as const)
		for (const relation of [
			undefined,
			"viewer",
			"editor",
			"manager",
			"denied",
		] as const)
			for (const permission of [
				"read",
				"update",
				"share",
				"delete",
				"restore",
				"manage",
			] as const) {
				const check: PolicyCheck = {
					kind: "resource",
					permission,
					input: {
						organizationId: "parity",
						epoch: before.epoch,
						actorId: "actor",
						actorType: "user",
						role,
						creator: true,
						target: { type: "project", id: "project" },
						grants: relation
							? [{ resourceId: "project", relation, teamId: "team" }]
							: [],
					},
				};
				expect(await evaluatePolicy(fga, check, f.options.openfgaUrl)).toBe(
					await evaluatePolicy(before, check),
				);
			}
	await expect(
		runSwitch(f.installation, "openfga", "rbac", "--dry-run"),
	).resolves.toMatchObject({ stdout: "authz-switch completed.\n" });
	expect(await getPublication(f.reader, f.options.installationId)).toEqual(fga);
	const switchToRbac = () =>
		runSwitch(
			f.installation,
			"openfga",
			"rbac",
			"--isolation-evidence",
			f.options.isolationEvidence,
		);
	await expect(switchToRbac()).resolves.toMatchObject({
		stdout: "authz-switch completed.\n",
	});
	await expect(
		f.resources.getProject(f.member, f.org, { id: f.project.id }),
	).resolves.toMatchObject({ id: f.project.id });
	expect(
		await getPublication(f.reader, f.options.installationId),
	).toMatchObject({
		backend: "rbac",
		epoch: before.epoch,
		generation: "3",
		storeId: null,
		modelId: null,
	});
	expect(
		(await f.app.query("SELECT * FROM tenancy.resource_grants")).rows,
	).toEqual(grants);
	expect(
		(await f.app.query("SELECT * FROM tenancy.memberships ORDER BY id")).rows,
	).toEqual(memberships);
	await expect(switchToRbac()).resolves.toMatchObject({
		stdout: "authz-switch completed.\n",
	});
	expect(
		(await getPublication(f.reader, f.options.installationId)).generation,
	).toBe("3");
});

it("keeps interrupted switches closed and resumes application and control cutover idempotently", async () => {
	const f = await fixture();
	await f.app.query(`CREATE FUNCTION foundation.fail_test_switch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic switch interruption'; END $$;
 CREATE TRIGGER fail_test_switch BEFORE UPDATE ON foundation.installation FOR EACH ROW EXECUTE FUNCTION foundation.fail_test_switch();`);
	await expect(
		switchAuthorization({ ...f.options, to: "openfga" }),
	).rejects.toThrow("synthetic switch interruption");
	await expect(
		getPublication(f.reader, f.options.installationId),
	).rejects.toThrow("readiness");
	await expect(
		switchAuthorization({ ...f.options, to: "rbac" }),
	).rejects.toThrow("Interrupted switch");
	await f.app.query(
		"DROP TRIGGER fail_test_switch ON foundation.installation; DROP FUNCTION foundation.fail_test_switch()",
	);
	await switchAuthorization({ ...f.options, to: "openfga" });
	expect(
		(await getPublication(f.reader, f.options.installationId)).generation,
	).toBe("2");
	const receipt = (
		await f.control.query("SELECT * FROM control.backend_switches")
	).rows[0];
	// Simulate a crash after the application commit, before independent publication.
	await f.control.query("BEGIN");
	await f.control.query(
		"UPDATE control.backend_switches SET completed_at=NULL",
	);
	await f.control.query(
		"UPDATE control.installations SET state='switching',backend='rbac',authorization_generation=1,store_id=NULL,model_id=NULL",
	);
	await f.control.query("COMMIT");
	await switchAuthorization({ ...f.options, to: "openfga" });
	expect(
		(await getPublication(f.reader, f.options.installationId)).generation,
	).toBe("2");
	expect(
		(await f.control.query("SELECT target FROM control.backend_switches"))
			.rows[0].target,
	).toEqual(receipt.target);
	await f.control.query(
		"UPDATE control.installations SET state='recovery_required'",
	);
	await expect(
		switchAuthorization({ ...f.options, to: "rbac" }),
	).rejects.toThrow("Ready installation");
});
