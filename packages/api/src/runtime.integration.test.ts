import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createTestInstallation } from "../../testing/src/installation";
import { applicationRuntime, shutdownApplicationRuntime } from "./runtime";

it("serves web readiness and journals deletion with no control URL", async () => {
	const installation = await createTestInstallation({
		backend: "rbac",
		colocatedControl: true,
	});
	const migrator = new Pool({ connectionString: installation.migrationUrl });
	const identity = new Pool({
		connectionString: installation.env.IDENTITY_DATABASE_URL,
	});
	const lifecycle = new URL(installation.env.DATABASE_URL);
	lifecycle.username = "saas_cook_lifecycle";
	const journal = new URL(installation.env.DATABASE_URL);
	journal.username = "saas_cook_journal_writer";
	try {
		for (const [key, value] of Object.entries({
			...installation.env,
			APP_ORIGIN: "https://example.test",
			CONTROL_DATABASE_URL: undefined,
			APP_NAME: "Synthetic integration fixture",
			DEFAULT_LOCALE: "en",
			PLATFORM_ENABLED: "true",
			LIFECYCLE_DATABASE_URL: lifecycle.toString(),
			JOURNAL_DATABASE_URL: journal.toString(),
			BILLING_ENABLED: "false",
			FILES_ENABLED: "false",
			ANALYTICS_ENABLED: "false",
		})) {
			vi.stubEnv(key, value);
		}
		const runtime = applicationRuntime();
		await expect(runtime.ready()).resolves.toBeUndefined();
		const userId = randomUUID();
		await identity.query(
			'INSERT INTO identity."user"(id,name,email,email_verified) VALUES($1,$1,$2,true)',
			[userId, `${userId}@example.test`],
		);
		const actor = {
			userId,
			authenticatedAt: new Date(),
			mfa: true,
			method: "passkey" as const,
			assertCurrent: async () => new Date(Date.now() + 60_000),
		};
		const privacy = runtime.platformModules?.privacy;
		if (!privacy) throw new Error("Platform services failed to initialize");
		const request = await privacy.request(actor, {
			kind: "account",
			operationKey: randomUUID(),
		});
		await expect(privacy.confirm(actor, request.id)).resolves.toMatchObject({
			state: "scheduled",
		});
		await migrator.query(
			"UPDATE control.installations SET state='recovery_required' WHERE installation_id=$1",
			[installation.env.INSTALLATION_ID],
		);
		await expect(runtime.ready()).rejects.toThrow("readiness");
	} finally {
		vi.unstubAllEnvs();
		await Promise.all([
			shutdownApplicationRuntime(),
			migrator.end(),
			identity.end(),
		]);
		await installation.cleanup();
	}
});
