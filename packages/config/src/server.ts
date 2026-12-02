import { seatCapacity } from "@saas-cook/api-contracts/inputs/tenancy";
import { createEnv, type StandardSchemaV1 } from "@t3-oss/env-core";
import { z } from "zod";
import { publicConfig } from "./client";

type Environment = Record<string, string | undefined>;

class RuntimeConfigurationError extends Error {
	// The Docker entrypoint loads separate bundles and identifies safe errors by code.
	readonly code = "SAAS_COOK_RUNTIME_CONFIGURATION";
}

function requireSettings<T>(
	env: T,
	fields: ReadonlyArray<keyof T>,
	context: string,
) {
	const missing = fields.filter((field) => !env[field]);
	if (missing.length)
		throw new RuntimeConfigurationError(
			`${context}. Missing: ${missing.join(", ")}`,
		);
}

function invalidSettings(
	issues: ReadonlyArray<{ readonly path?: ReadonlyArray<unknown> }>,
	runtimeEnv: Environment,
): never {
	// Issue messages can include input values. Only report schema field names.
	const fields = new Set(issues.map((issue) => issue.path?.[0]));
	const settings = [...fields]
		.filter((name): name is string => typeof name === "string")
		.map((name) => `${name} (${runtimeEnv[name] ? "invalid" : "missing"})`);
	throw new RuntimeConfigurationError(
		`Invalid runtime configuration: ${settings.join(", ")}`,
	);
}

const databaseUrl = z.url().refine((url) => {
	const parsed = URL.parse(url);
	return (
		parsed !== null && ["postgres:", "postgresql:"].includes(parsed.protocol)
	);
});
const optionalDatabaseUrl = z.preprocess(
	(value) => (typeof value === "string" && !value.trim() ? undefined : value),
	databaseUrl.optional(),
);
const origin = z.url().refine((value) => {
	const url = URL.parse(value);
	return (
		url !== null &&
		["http:", "https:"].includes(url.protocol) &&
		url.origin === value
	);
});
function validateAuthorization<
	T extends { AUTHORIZATION_BACKEND: string; OPENFGA_API_URL?: string },
>(env: T): T {
	if (env.AUTHORIZATION_BACKEND === "openfga" && !env.OPENFGA_API_URL)
		throw new RuntimeConfigurationError(
			"OpenFGA backend requires OPENFGA_API_URL (missing)",
		);
	return env;
}
const authorization = {
	CONTROL_DATABASE_URL: optionalDatabaseUrl,
	INSTALLATION_ID: z.uuid(),
	AUTHORIZATION_BACKEND: z.enum(["rbac", "openfga"]).default("rbac"),
	OPENFGA_API_URL: origin.optional(),
};
const identity = {
	IDENTITY_DATABASE_URL: databaseUrl,
	AUTH_SECRET: z.string().min(32),
	AUTH_INGRESS_SECRET: z.string().min(32).optional(),
};
const files = {
	FILES_ENABLED: z.enum(["true", "false"]).default("false"),
	FILES_S3_ENDPOINT: z.url().optional(),
	FILES_S3_REGION: z.string().default("us-east-1"),
	FILES_S3_BUCKET: z.string().min(3).max(63).optional(),
	FILES_S3_UPLOAD_KEY: z.string().optional(),
	FILES_S3_UPLOAD_SECRET: z.string().optional(),
	FILES_S3_FINALIZER_KEY: z.string().optional(),
	FILES_S3_FINALIZER_SECRET: z.string().optional(),
	FILES_CAPACITY_BYTES: z.coerce
		.number()
		.int()
		.min(0)
		.max(1000000000)
		.default(52428800),
};
const platform = {
	PLATFORM_ENABLED: z.enum(["true", "false"]).default("false"),
	LIFECYCLE_DATABASE_URL: databaseUrl.optional(),
	JOURNAL_DATABASE_URL: databaseUrl.optional(),
	APP_ENV: z.enum(["development", "test", "production"]).default("development"),
	OUTGOING_ALLOWED_HOSTS: z
		.string()
		.default("")
		.transform((v) => v.split(",").filter(Boolean))
		.refine((v) => v.length <= 20 && v.every((s) => /^[a-z0-9.-]+$/.test(s))),
	ANALYTICS_ENABLED: z.enum(["true", "false"]).default("false"),
	POSTHOG_HOST: origin.default("https://us.i.posthog.com"),
	POSTHOG_PROJECT_ID: z
		.string()
		.regex(/^[0-9]+$/)
		.optional(),
	POSTHOG_TOKEN: z.string().min(16).optional(),
	POSTHOG_PERSONAL_KEY: z.string().min(16).optional(),
	OPTIONAL_EMAIL_FEEDBACK_SECRET: z.string().min(32).optional(),
};
function validatePlatform<
	T extends {
		PLATFORM_ENABLED: string;
		LIFECYCLE_DATABASE_URL?: string;
		JOURNAL_DATABASE_URL?: string;
		ANALYTICS_ENABLED: string;
		POSTHOG_PROJECT_ID?: string;
		POSTHOG_TOKEN?: string;
		POSTHOG_PERSONAL_KEY?: string;
	},
>(env: T): T {
	if (env.PLATFORM_ENABLED === "true")
		requireSettings(
			env,
			["LIFECYCLE_DATABASE_URL", "JOURNAL_DATABASE_URL"],
			"Platform requires restricted lifecycle and journal writer credentials",
		);
	if (
		env.LIFECYCLE_DATABASE_URL &&
		new URL(env.LIFECYCLE_DATABASE_URL).username !== "saas_cook_lifecycle"
	)
		throw new RuntimeConfigurationError(
			"LIFECYCLE_DATABASE_URL requires the dedicated saas_cook_lifecycle role",
		);
	if (
		env.JOURNAL_DATABASE_URL &&
		new URL(env.JOURNAL_DATABASE_URL).username !== "saas_cook_journal_writer"
	)
		throw new RuntimeConfigurationError(
			"JOURNAL_DATABASE_URL requires the dedicated saas_cook_journal_writer role",
		);
	if (env.ANALYTICS_ENABLED === "true") {
		if (env.PLATFORM_ENABLED !== "true")
			throw new RuntimeConfigurationError(
				"ANALYTICS_ENABLED requires PLATFORM_ENABLED=true",
			);
		requireSettings(
			env,
			["POSTHOG_PROJECT_ID", "POSTHOG_TOKEN", "POSTHOG_PERSONAL_KEY"],
			"Analytics requires configured capture and deletion APIs",
		);
	}
	return env;
}
const billing = {
	BILLING_ENABLED: z.enum(["true", "false"]).default("false"),
	STRIPE_MODE: z.enum(["test", "live"]).default("test"),
	STRIPE_SECRET_KEY: z.string().optional(),
	STRIPE_WEBHOOK_SECRET: z.string().optional(),
	STRIPE_ACCOUNT_ID: z
		.string()
		.regex(/^acct_[A-Za-z0-9]+$/)
		.optional(),
	STRIPE_PORTAL_CONFIGURATION_ID: z
		.string()
		.regex(/^bpc_[A-Za-z0-9]+$/)
		.optional(),
	DEFAULT_PROJECT_CREATES_PER_MONTH: z
		.union([
			z.literal("unlimited"),
			z.coerce.number().int().min(0).max(1000000),
		])
		.default(1000),
	USAGE_NOTICE_THRESHOLDS: z
		.string()
		.default("80,95,100")
		.transform((v) => v.split(",").map(Number))
		.refine(
			(v) =>
				v.length > 0 &&
				v.length <= 10 &&
				new Set(v).size === v.length &&
				v.every((n) => Number.isInteger(n) && n > 0 && n <= 100),
		),
};
function validateOptionalModules<
	T extends {
		BILLING_ENABLED: string;
		STRIPE_MODE: string;
		STRIPE_SECRET_KEY?: string;
		STRIPE_WEBHOOK_SECRET?: string;
		STRIPE_ACCOUNT_ID?: string;
		STRIPE_PORTAL_CONFIGURATION_ID?: string;
		FILES_ENABLED?: string;
		FILES_S3_BUCKET?: string;
		FILES_S3_UPLOAD_KEY?: string;
		FILES_S3_UPLOAD_SECRET?: string;
		FILES_S3_FINALIZER_KEY?: string;
		FILES_S3_FINALIZER_SECRET?: string;
	},
>(env: T): T {
	if (env.BILLING_ENABLED === "true") {
		requireSettings(
			env,
			[
				"STRIPE_SECRET_KEY",
				"STRIPE_WEBHOOK_SECRET",
				"STRIPE_ACCOUNT_ID",
				"STRIPE_PORTAL_CONFIGURATION_ID",
			],
			"Invalid billing configuration",
		);
		if (
			!env.STRIPE_SECRET_KEY?.startsWith(
				env.STRIPE_MODE === "test" ? "sk_test_" : "sk_live_",
			)
		)
			throw new RuntimeConfigurationError(
				"Invalid billing configuration: STRIPE_SECRET_KEY must match STRIPE_MODE",
			);
		if (!env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"))
			throw new RuntimeConfigurationError(
				"Invalid billing configuration: STRIPE_WEBHOOK_SECRET must start with whsec_",
			);
	}
	if (env.FILES_ENABLED === "true")
		requireSettings(
			env,
			[
				"FILES_S3_BUCKET",
				"FILES_S3_UPLOAD_KEY",
				"FILES_S3_UPLOAD_SECRET",
				"FILES_S3_FINALIZER_KEY",
				"FILES_S3_FINALIZER_SECRET",
			],
			"Invalid file storage configuration",
		);
	return env;
}
function options(runtimeEnv: Environment) {
	return {
		emptyStringAsUndefined: true,
		onValidationError: (issues: readonly StandardSchemaV1.Issue[]) =>
			invalidSettings(issues, runtimeEnv),
	};
}
function withDatabaseFallback(
	runtimeEnv: Environment,
	field: "IDENTITY_DATABASE_URL" | "WORKER_DATABASE_URL",
): Environment {
	if (runtimeEnv[field]?.trim() || !runtimeEnv.DATABASE_URL?.trim())
		return runtimeEnv;
	console.warn(`Warning: ${field} is unset or blank. Using DATABASE_URL.`);
	return { ...runtimeEnv, [field]: runtimeEnv.DATABASE_URL };
}
const dashboardToggle = z
	.enum(["true", "false"])
	.default("true")
	.transform((value) => value === "true");
const dashboard = {
	DASHBOARD_SEARCH_ENABLED: dashboardToggle,
	DASHBOARD_CUSTOMERS_ENABLED: dashboardToggle,
	DASHBOARD_BILLING_ENABLED: dashboardToggle,
	DASHBOARD_API_KEYS_ENABLED: dashboardToggle,
	DASHBOARD_DATA_ENABLED: dashboardToggle,
};

/** Validates the dashboard switches and returns only the booleans safe to send to the browser. */
export function readDashboardFeatures(runtimeEnv: Environment = process.env) {
	const env = createEnv({
		...options(runtimeEnv),
		server: dashboard,
		runtimeEnv,
	});
	return {
		search: env.DASHBOARD_SEARCH_ENABLED,
		customers: env.DASHBOARD_CUSTOMERS_ENABLED,
		billing: env.DASHBOARD_BILLING_ENABLED,
		keys: env.DASHBOARD_API_KEYS_ENABLED,
		data: env.DASHBOARD_DATA_ENABLED,
	};
}

/**
 * Validate web settings before startup and warn when a blank or unset identity URL falls back to DATABASE_URL.
 * @param runtimeEnv - Environment values to validate, defaulting to the process environment.
 * @returns Validated web configuration, including the resolved identity URL.
 * @throws If any required configuration is missing or invalid.
 */
export function readWebEnv(runtimeEnv: Environment = process.env) {
	// Public values are runtime inputs too: reject invalid locale/branding before
	// serving health checks or pages, without logging the supplied values.
	try {
		publicConfig(runtimeEnv);
	} catch (error) {
		if (error instanceof z.ZodError) invalidSettings(error.issues, runtimeEnv);
		throw error;
	}
	const resolvedEnv = withDatabaseFallback(runtimeEnv, "IDENTITY_DATABASE_URL");
	const env = createEnv({
		...options(resolvedEnv),
		server: {
			DATABASE_URL: databaseUrl,
			APP_ORIGIN: origin,
			DEFAULT_SEAT_CAPACITY: z
				.string()
				.regex(/^[0-9]+$/)
				.transform(Number)
				.pipe(seatCapacity.min(1))
				.default(1),
			DEFAULT_PROJECT_CAPACITY: z
				.union([
					z.literal("unlimited"),
					z.coerce.number().int().min(0).max(1000000),
				])
				.default(100),
			...identity,
			...dashboard,
			...authorization,
			...billing,
			...files,
			...platform,
		},
		runtimeEnv: resolvedEnv,
	});
	if (env.AUTH_INGRESS_SECRET === env.AUTH_SECRET) {
		throw new RuntimeConfigurationError(
			"Authentication and ingress signing keys must differ (AUTH_SECRET and AUTH_INGRESS_SECRET)",
		);
	}
	return validateAuthorization(validatePlatform(validateOptionalModules(env)));
}
/**
 * Validate worker settings before startup and warn when a blank or unset worker URL falls back to DATABASE_URL.
 * @param runtimeEnv - Environment values to validate, defaulting to the process environment.
 * @returns Validated worker configuration, including the resolved worker URL.
 * @throws If any required configuration is missing or invalid.
 */
export function readWorkerEnv(runtimeEnv: Environment = process.env) {
	const resolvedEnv = withDatabaseFallback(runtimeEnv, "WORKER_DATABASE_URL");
	return validateAuthorization(
		validatePlatform(
			validateOptionalModules(
				createEnv({
					...options(resolvedEnv),
					server: {
						WORKER_DATABASE_URL: databaseUrl,
						APP_ORIGIN: origin.default("http://localhost:3000"),
						...billing,
						...files,
						...platform,
						DEFAULT_PROJECT_CAPACITY: z
							.union([
								z.literal("unlimited"),
								z.coerce.number().int().min(0).max(1000000),
							])
							.default(100),
						AUTH_SECRET: z.string().min(32),
						SMTP_HOST: z.string().min(1),
						SMTP_PORT: z.coerce.number().int().min(1).max(65535),
						SMTP_FROM: z.email().default("security@localhost.test"),
						SMTP_SECURE: z.enum(["true", "false"]).default("false"),
						SMTP_USERNAME: z.string().optional(),
						SMTP_PASSWORD: z.string().optional(),
						...authorization,
					},
					runtimeEnv: resolvedEnv,
				}),
			),
		),
	);
}
export function readMigrationEnv(runtimeEnv: Environment = process.env) {
	return createEnv({
		...options(runtimeEnv),
		server: { MIGRATION_DATABASE_URL: databaseUrl },
		runtimeEnv,
	});
}
/**
 * Read authorization maintenance credentials and the configured backend.
 * @param runtimeEnv - Environment values to validate, defaulting to the process environment.
 * @param switchTarget - Target backend for a switch. Switching to RBAC can run without an OpenFGA URL.
 * @returns Validated command settings with the source backend preserved for a switch.
 * Omit both control URLs to use the application migrator for the colocated control schema.
 * @throws If credentials or settings are invalid, or required OpenFGA configuration is missing.
 */
export function readAuthorizationCommandEnv(
	runtimeEnv: Environment = process.env,
	switchTarget?: "rbac" | "openfga",
) {
	const env = createEnv({
		...options(runtimeEnv),
		server: {
			MIGRATION_DATABASE_URL: databaseUrl,
			CONTROL_DATABASE_URL: optionalDatabaseUrl,
			CONTROL_ADMIN_DATABASE_URL: optionalDatabaseUrl,
			INSTALLATION_ID: z.uuid(),
			AUTHORIZATION_BACKEND: z.enum(["rbac", "openfga"]).default("rbac"),
			OPENFGA_API_URL: origin.optional(),
		},
		runtimeEnv,
	});
	if (env.CONTROL_DATABASE_URL && !env.CONTROL_ADMIN_DATABASE_URL)
		throw new RuntimeConfigurationError(
			"CONTROL_ADMIN_DATABASE_URL (missing) for the configured control database",
		);
	return switchTarget === "rbac" ? env : validateAuthorization(env);
}
export function readOperatorCommandEnv(runtimeEnv: Environment = process.env) {
	return validateAuthorization(
		createEnv({
			...options(runtimeEnv),
			server: {
				DATABASE_URL: databaseUrl,
				CONTROL_ADMIN_DATABASE_URL: databaseUrl,
				INSTALLATION_ID: z.uuid(),
				AUTHORIZATION_BACKEND: z.enum(["rbac", "openfga"]).default("rbac"),
				OPENFGA_API_URL: origin.optional(),
				APP_ORIGIN: origin,
				AUTH_SECRET: z.string().min(32),
				OWNER_RECOVERY_PUBLIC_KEY: z.string().min(32),
			},
			runtimeEnv,
		}),
	);
}
/**
 * Validate settings for combined web and worker startup, including their database fallbacks.
 * @param runtimeEnv - Environment values to validate, defaulting to the process environment.
 * @returns Validated settings for both processes.
 * @throws If settings are invalid, an explicit worker URL shares the web role, or privileged credentials are present.
 */
export function readServeEnv(runtimeEnv: Environment = process.env) {
	const web = readWebEnv(runtimeEnv);
	const worker = readWorkerEnv(runtimeEnv);
	if (
		runtimeEnv.WORKER_DATABASE_URL?.trim() &&
		new URL(web.DATABASE_URL).username ===
			new URL(worker.WORKER_DATABASE_URL).username
	) {
		throw new RuntimeConfigurationError(
			"Web and worker database roles must differ (DATABASE_URL and WORKER_DATABASE_URL)",
		);
	}
	const privileged = [
		"MIGRATION_DATABASE_URL",
		"AUTHZ_PUBLISH_TOKEN",
		"TEST_DATABASE_ADMIN_URL",
		"CONTROL_ADMIN_DATABASE_URL",
		"RECOVERY_DATABASE_URL",
		"PLATFORM_OPERATOR_DATABASE_URL",
		"JOURNAL_ADMIN_DATABASE_URL",
		"OWNER_RECOVERY_SECRET",
	].filter((name) => runtimeEnv[name]?.trim());
	if (privileged.length)
		throw new RuntimeConfigurationError(
			`Privileged command credentials must not be provided to serve: ${privileged.join(", ")}`,
		);
	return { ...web, ...worker };
}

export function readPlatformCommandEnv(runtimeEnv: Environment = process.env) {
	return createEnv({
		...options(runtimeEnv),
		server: {
			...files,
			...billing,
			...platform,
			CONTROL_ADMIN_DATABASE_URL: optionalDatabaseUrl,
			CONTROL_DATABASE_URL: optionalDatabaseUrl,
			RECOVERY_DATABASE_URL: databaseUrl.optional(),
			PLATFORM_OPERATOR_DATABASE_URL: databaseUrl.optional(),
			INSTALLATION_ID: z.uuid().optional(),
			AUTHORIZATION_BACKEND: z.enum(["rbac", "openfga"]).default("rbac"),
			OPENFGA_API_URL: origin.optional(),
			AUTH_SECRET: z.string().min(32).optional(),
			RECOVERY_PUBLIC_KEY: z.string().min(32).optional(),
		},
		runtimeEnv,
	});
}
