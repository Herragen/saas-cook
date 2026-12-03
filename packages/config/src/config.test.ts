import { describe, expect, it, vi } from "vitest";
import { publicConfig } from "./client";
import {
	readAuthorizationCommandEnv,
	readDashboardFeatures,
	readMigrationEnv,
	readServeEnv,
	readWebEnv,
	readWorkerEnv,
} from "./server";

const valid = {
	DATABASE_URL: "postgres://web:secret@localhost/app",
	WORKER_DATABASE_URL: "postgres://worker:secret@localhost/app",
	APP_ORIGIN: "https://example.test",
	IDENTITY_DATABASE_URL: "postgres://identity:secret@localhost/app",
	CONTROL_DATABASE_URL: "postgres://reader:secret@localhost/control",
	INSTALLATION_ID: "10000000-0000-4000-8000-000000000001",
	OPENFGA_API_URL: "http://localhost:8080",
	AUTH_SECRET: "synthetic_configuration_test_secret_0000",
	SMTP_HOST: "localhost",
	SMTP_PORT: "1026",
};
describe("runtime configuration", () => {
	it.each(["", " ", undefined])(
		"allows platform startup with database URLs set to %j",
		(value) => {
			const { LIFECYCLE_DATABASE_URL, JOURNAL_DATABASE_URL } = readServeEnv({
				...valid,
				PLATFORM_ENABLED: "true",
				LIFECYCLE_DATABASE_URL: value,
				JOURNAL_DATABASE_URL: value,
			});
			expect(LIFECYCLE_DATABASE_URL).toBeUndefined();
			expect(JOURNAL_DATABASE_URL).toBeUndefined();
		},
	);

	it("preserves dedicated role validation for configured platform database URLs", () => {
		const env = { ...valid, PLATFORM_ENABLED: "true" };
		const lifecycleUrl = "postgres://saas_cook_lifecycle:secret@localhost/app";
		const journalUrl =
			"postgres://saas_cook_journal_writer:secret@localhost/control";
		expect(
			readServeEnv({ ...env, LIFECYCLE_DATABASE_URL: lifecycleUrl }),
		).toMatchObject({
			LIFECYCLE_DATABASE_URL: lifecycleUrl,
			JOURNAL_DATABASE_URL: undefined,
		});
		expect(
			readServeEnv({ ...env, JOURNAL_DATABASE_URL: journalUrl }),
		).toMatchObject({
			LIFECYCLE_DATABASE_URL: undefined,
			JOURNAL_DATABASE_URL: journalUrl,
		});
		expect(() =>
			readWebEnv({ ...env, LIFECYCLE_DATABASE_URL: valid.DATABASE_URL }),
		).toThrow(
			"LIFECYCLE_DATABASE_URL requires the dedicated saas_cook_lifecycle role",
		);
		expect(() =>
			readWorkerEnv({
				...env,
				JOURNAL_DATABASE_URL: valid.WORKER_DATABASE_URL,
			}),
		).toThrow(
			"JOURNAL_DATABASE_URL requires the dedicated saas_cook_journal_writer role",
		);
	});

	it("validates each process without requiring unrelated credentials", () => {
		expect(readWebEnv(valid).APP_ORIGIN).toBe(valid.APP_ORIGIN);
		expect(readWorkerEnv(valid).WORKER_DATABASE_URL).toBe(
			valid.WORKER_DATABASE_URL,
		);
		expect(
			readMigrationEnv({ MIGRATION_DATABASE_URL: valid.DATABASE_URL })
				.MIGRATION_DATABASE_URL,
		).toBe(valid.DATABASE_URL);
		expect(() => readWebEnv({})).toThrow("DATABASE_URL (missing)");
		expect(() => readWorkerEnv({})).toThrow("SMTP_HOST (missing)");
		expect(() => readMigrationEnv({})).toThrow(
			"MIGRATION_DATABASE_URL (missing)",
		);
	});
	it.each(["", " ", undefined])(
		"falls back to DATABASE_URL with warnings when dedicated URLs are %j",
		(value) => {
			const env = {
				...valid,
				IDENTITY_DATABASE_URL: value,
				WORKER_DATABASE_URL: value,
			};
			const identityWarning =
				"Warning: IDENTITY_DATABASE_URL is unset or blank. Using DATABASE_URL.";
			const workerWarning =
				"Warning: WORKER_DATABASE_URL is unset or blank. Using DATABASE_URL.";
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			try {
				expect(readWebEnv(env).IDENTITY_DATABASE_URL).toBe(valid.DATABASE_URL);
				expect(readWorkerEnv(env).WORKER_DATABASE_URL).toBe(valid.DATABASE_URL);
				expect(readServeEnv(env)).toMatchObject({
					IDENTITY_DATABASE_URL: valid.DATABASE_URL,
					WORKER_DATABASE_URL: valid.DATABASE_URL,
				});
				expect(warn.mock.calls).toEqual([
					[identityWarning],
					[workerWarning],
					[identityWarning],
					[workerWarning],
				]);
			} finally {
				warn.mockRestore();
			}
		},
	);
	it("rejects malformed configuration without leaking values", () => {
		expect(() =>
			readWebEnv({
				...valid,
				DATABASE_URL: "secret-password",
				AUTH_SECRET: "",
			}),
		).toThrow(
			/^Invalid runtime configuration: DATABASE_URL \(invalid\), AUTH_SECRET \(missing\)$/,
		);
		expect(() =>
			readWebEnv({ ...valid, APP_ORIGIN: "https://example.test/path" }),
		).toThrow();
		expect(() =>
			readWebEnv({ ...valid, IDENTITY_DATABASE_URL: "secret-password" }),
		).toThrow("IDENTITY_DATABASE_URL (invalid)");
		expect(() =>
			readWorkerEnv({ ...valid, WORKER_DATABASE_URL: "secret-password" }),
		).toThrow("WORKER_DATABASE_URL (invalid)");
		expect(() =>
			readServeEnv({ ...valid, WORKER_DATABASE_URL: valid.DATABASE_URL }),
		).toThrow("roles must differ (DATABASE_URL and WORKER_DATABASE_URL)");
		expect(() =>
			readServeEnv({ ...valid, MIGRATION_DATABASE_URL: valid.DATABASE_URL }),
		).toThrow(
			"Privileged command credentials must not be provided to serve: MIGRATION_DATABASE_URL",
		);
	});
	it.each(["", " ", undefined])(
		"allows combined startup and bootstrap without control URLs set to %j",
		(value) => {
			const env = {
				...valid,
				CONTROL_DATABASE_URL: value,
				CONTROL_ADMIN_DATABASE_URL: value,
				MIGRATION_DATABASE_URL: valid.DATABASE_URL,
			};
			expect(
				readServeEnv({ ...env, MIGRATION_DATABASE_URL: undefined })
					.CONTROL_DATABASE_URL,
			).toBeUndefined();
			expect(
				readAuthorizationCommandEnv(env).CONTROL_ADMIN_DATABASE_URL,
			).toBeUndefined();
		},
	);
	it("still validates configured control URLs and dedicated command credentials", () => {
		expect(readServeEnv(valid).CONTROL_DATABASE_URL).toBe(
			valid.CONTROL_DATABASE_URL,
		);
		expect(() =>
			readServeEnv({ ...valid, CONTROL_DATABASE_URL: "private-invalid-url" }),
		).toThrow("CONTROL_DATABASE_URL (invalid)");
		const command = { ...valid, MIGRATION_DATABASE_URL: valid.DATABASE_URL };
		expect(() => readAuthorizationCommandEnv(command)).toThrow(
			"CONTROL_ADMIN_DATABASE_URL (missing)",
		);
		expect(
			readAuthorizationCommandEnv({
				...command,
				CONTROL_ADMIN_DATABASE_URL: valid.CONTROL_DATABASE_URL,
			}).CONTROL_ADMIN_DATABASE_URL,
		).toBe(valid.CONTROL_DATABASE_URL);
	});
	it("only exposes allowlisted public configuration", () => {
		expect(
			publicConfig({
				...valid,
				APP_NAME: "Demo",
				DEFAULT_LOCALE: "es",
				AUTH_SECRET: "secret",
				AUTH_INGRESS_SECRET: "ingress-secret",
			}),
		).toEqual({ appName: "Demo", defaultLocale: "es" });
	});
	it("validates an independent web-only ingress signing key", () => {
		const configured = {
			...valid,
			AUTH_INGRESS_SECRET: "synthetic_independent_ingress_secret_0000",
		};
		expect(readWebEnv(configured).AUTH_INGRESS_SECRET).toBe(
			configured.AUTH_INGRESS_SECRET,
		);
		expect(readWorkerEnv(configured)).not.toHaveProperty("AUTH_INGRESS_SECRET");
		expect(() =>
			readWebEnv({ ...valid, AUTH_INGRESS_SECRET: "too-short" }),
		).toThrow(/^Invalid runtime configuration/);
		expect(() =>
			readWebEnv({ ...valid, AUTH_INGRESS_SECRET: valid.AUTH_SECRET }),
		).toThrow("signing keys must differ");
	});
	it.each([
		["DEFAULT_LOCALE", "sensitive-invalid-locale"],
		["APP_NAME", " "],
		["APP_NAME", "x".repeat(81)],
	])(
		"rejects invalid public configuration before web startup",
		(key, value) => {
			expect(() => readWebEnv({ ...valid, [key]: value })).toThrow(
				new RegExp(`^Invalid runtime configuration: ${key} \\(invalid\\)$`),
			);
		},
	);
	it.each([
		"MIGRATION_DATABASE_URL",
		"AUTHZ_PUBLISH_TOKEN",
		"TEST_DATABASE_ADMIN_URL",
		"CONTROL_ADMIN_DATABASE_URL",
		"OWNER_RECOVERY_SECRET",
	])("rejects privileged %s in combined serve mode", (key) => {
		expect(() =>
			readServeEnv({ ...valid, [key]: "sensitive-credential" }),
		).toThrow(
			new RegExp(
				`^Privileged command credentials must not be provided to serve: ${key}$`,
			),
		);
	});
});

it("validates the web-only initial organization seat capacity", () => {
	expect(readWebEnv(valid).DEFAULT_SEAT_CAPACITY).toBe(1);
	const configured = { ...valid, DEFAULT_SEAT_CAPACITY: "5" };
	expect(readWebEnv(configured).DEFAULT_SEAT_CAPACITY).toBe(5);
	expect(publicConfig(configured)).not.toHaveProperty("DEFAULT_SEAT_CAPACITY");
	expect(readWorkerEnv(configured)).not.toHaveProperty("DEFAULT_SEAT_CAPACITY");
	for (const value of ["0", "-1", "1.5", "unlimited", "100001"])
		expect(() =>
			readWebEnv({ ...valid, DEFAULT_SEAT_CAPACITY: value }),
		).toThrow(/^Invalid runtime configuration/);
});

it("validates the server-only Project capacity preset", () => {
	expect(readWebEnv(valid).DEFAULT_PROJECT_CAPACITY).toBe(100);
	expect(
		readWebEnv({
			...valid,
			DEFAULT_PROJECT_CAPACITY: "unlimited",
		}),
	).toMatchObject({
		DEFAULT_PROJECT_CAPACITY: "unlimited",
	});
	for (const value of ["-1", "1.5", "unbounded", "1000001"])
		expect(() =>
			readWebEnv({ ...valid, DEFAULT_PROJECT_CAPACITY: value }),
		).toThrow();
	expect(
		publicConfig({
			...valid,
			DEFAULT_PROJECT_CAPACITY: "100",
		}),
	).not.toHaveProperty("DEFAULT_PROJECT_CAPACITY");
});

it("keeps Foundation credential-free and validates enabled Stripe mode plus local quota policies", () => {
	expect(readWebEnv(valid).BILLING_ENABLED).toBe("false");
	expect(readWebEnv(valid).DEFAULT_PROJECT_CREATES_PER_MONTH).toBe(1000);
	expect(() => readWebEnv({ ...valid, BILLING_ENABLED: "true" })).toThrow(
		"Invalid billing configuration. Missing: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_ACCOUNT_ID, STRIPE_PORTAL_CONFIGURATION_ID",
	);
	const billing = {
		...valid,
		BILLING_ENABLED: "true",
		STRIPE_MODE: "test",
		STRIPE_SECRET_KEY: "sk_test_synthetic",
		STRIPE_ACCOUNT_ID: "acct_synthetic",
		STRIPE_WEBHOOK_SECRET: "whsec_synthetic",
		STRIPE_PORTAL_CONFIGURATION_ID: "bpc_synthetic",
	};
	expect(readWebEnv(billing).BILLING_ENABLED).toBe("true");
	expect(() => readWorkerEnv({ ...billing, STRIPE_MODE: "live" })).toThrow(
		"Invalid billing configuration",
	);
	for (const value of ["-1", "0.5", "1000001"])
		expect(() =>
			readWebEnv({ ...valid, DEFAULT_PROJECT_CREATES_PER_MONTH: value }),
		).toThrow();
	for (const value of ["0", "101", "80,80"])
		expect(() =>
			readWebEnv({ ...valid, USAGE_NOTICE_THRESHOLDS: value }),
		).toThrow();
	expect(publicConfig(billing)).not.toHaveProperty("STRIPE_SECRET_KEY");
});

it("keeps storage disabled by default and refuses incomplete file credentials without exposing secrets", () => {
	expect(readWebEnv(valid).FILES_ENABLED).toBe("false");
	expect(() =>
		readWebEnv({
			...valid,
			FILES_ENABLED: "true",
			FILES_S3_UPLOAD_SECRET: "sensitive",
		}),
	).toThrow(
		"Invalid file storage configuration. Missing: FILES_S3_BUCKET, FILES_S3_UPLOAD_KEY, FILES_S3_FINALIZER_KEY, FILES_S3_FINALIZER_SECRET",
	);
	expect(
		publicConfig({ ...valid, FILES_S3_UPLOAD_SECRET: "sensitive" }),
	).not.toHaveProperty("FILES_S3_UPLOAD_SECRET");
});

it("defaults to RBAC without OpenFGA and requires explicit OpenFGA configuration", () => {
	const withoutFga = { ...valid, OPENFGA_API_URL: undefined };
	expect(readWebEnv(withoutFga).AUTHORIZATION_BACKEND).toBe("rbac");
	expect(readWorkerEnv(withoutFga).AUTHORIZATION_BACKEND).toBe("rbac");
	expect(() =>
		readWebEnv({ ...withoutFga, AUTHORIZATION_BACKEND: "openfga" }),
	).toThrow("OpenFGA backend requires");
	expect(() =>
		readWorkerEnv({ ...withoutFga, AUTHORIZATION_BACKEND: "openfga" }),
	).toThrow("OpenFGA backend requires");
	expect(() =>
		readWebEnv({ ...valid, AUTHORIZATION_BACKEND: "unknown" }),
	).toThrow();
	expect(
		readWebEnv({ ...valid, AUTHORIZATION_BACKEND: "openfga" })
			.AUTHORIZATION_BACKEND,
	).toBe("openfga");
});

it("defaults every dashboard feature on and validates switches at web startup", () => {
	expect(readDashboardFeatures({})).toEqual({
		search: true,
		customers: true,
		billing: true,
		keys: true,
		data: true,
	});
	expect(readDashboardFeatures({ DASHBOARD_SEARCH_ENABLED: "false" })).toEqual({
		...readDashboardFeatures({}),
		search: false,
	});
	expect(() =>
		readWebEnv({ ...valid, DASHBOARD_SEARCH_ENABLED: "off" }),
	).toThrow("Invalid runtime configuration");
});
