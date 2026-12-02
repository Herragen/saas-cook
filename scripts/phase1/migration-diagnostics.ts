import { DatabaseError } from "pg";

const sqlHints: Readonly<Record<string, string>> = {
	"28000":
		"PostgreSQL rejected the connection. Check the migration role and host authentication rules.",
	"28P01":
		"PostgreSQL rejected the password. Check the credentials in MIGRATION_DATABASE_URL.",
	"3D000":
		"The target database does not exist. Check the database name in MIGRATION_DATABASE_URL.",
	"3F000":
		"A required database schema is missing. Check which migrations have been applied.",
	"42501":
		"PostgreSQL denied permission. Check the migrator's ownership and grants.",
	"42601":
		"PostgreSQL reported a SQL syntax error. Check the pending migration and server version.",
	"42704":
		"A required database object is missing. Check prerequisite roles, types, and extensions.",
	"42P01":
		"A required table or view is missing. Check which migrations have been applied.",
	"42P07":
		"A relation already exists. Check the schema and migration journal for drift.",
	"55P03":
		"PostgreSQL could not acquire a lock. Check for another migration or open transaction.",
	"57014":
		"PostgreSQL canceled the statement. Check statement timeouts and operator cancellations.",
	"40P01":
		"PostgreSQL detected a deadlock. Check for concurrent database activity.",
};

const connectionHints: Readonly<Record<string, string>> = {
	ECONNREFUSED:
		"The connection was refused. Check that PostgreSQL is running and that the host and port are correct.",
	ECONNRESET:
		"The connection was reset. Check PostgreSQL, its proxy, and the network connection.",
	ENOTFOUND:
		"The database host could not be resolved. Check the hostname in MIGRATION_DATABASE_URL.",
	EAI_AGAIN:
		"The database host could not be resolved. Check DNS or retry once it is available.",
	ETIMEDOUT:
		"The connection timed out. Check the host, port, and network access.",
	EHOSTUNREACH: "The database host is unreachable. Check network access.",
	ENETUNREACH: "The database network is unreachable. Check network access.",
	ENOENT:
		"A required file or local socket was not found. Check the migration files and database connection settings.",
	EACCES:
		"The process lacks access to a file or socket. Check local permissions.",
	EPERM:
		"The process lacks permission for the operation. Check local permissions and network access.",
	SELF_SIGNED_CERT_IN_CHAIN:
		"PostgreSQL TLS verification failed. Check the trusted CA configuration.",
	DEPTH_ZERO_SELF_SIGNED_CERT:
		"PostgreSQL TLS verification failed. Check the trusted CA configuration.",
	UNABLE_TO_VERIFY_LEAF_SIGNATURE:
		"PostgreSQL TLS verification failed. Check the trusted CA configuration.",
	ERR_TLS_CERT_ALTNAME_INVALID:
		"The TLS certificate does not match the database hostname.",
};

/**
 * Explain a migration failure using fixed guidance and database or system error codes.
 * @param error - The error from migration setup, PostgreSQL, Drizzle, or pg-boss.
 * @returns A log-safe status and explanation. Raw driver messages, SQL, and connection settings stay private.
 */
export function migrationFailure(error: unknown): {
	status: string;
	detail: string;
} {
	for (let depth = 0; depth < 8 && error instanceof Error; depth++) {
		const code = "code" in error ? error.code : undefined;
		if (
			error instanceof DatabaseError &&
			typeof code === "string" &&
			/^[0-9A-Z]{5}$/.test(code)
		) {
			let hint = sqlHints[code] ?? "PostgreSQL rejected the operation.";
			if (code.startsWith("23"))
				hint =
					"Existing data violates a database constraint. Check the pending migration's data requirements.";
			return { status: code, detail: `${hint} (SQLSTATE ${code})` };
		}
		if (typeof code === "string" && Object.hasOwn(connectionHints, code))
			return { status: code, detail: `${connectionHints[code]} (${code})` };

		switch (error.message) {
			case "Migrations require the dedicated saas_cook_migrator role":
				return {
					status: "migration_role_required",
					detail: "MIGRATION_DATABASE_URL must connect as saas_cook_migrator.",
				};
			case "Connection terminated due to connection timeout":
				return {
					status: "connection_timeout",
					detail:
						"The connection timed out. Check the database host, port, and network access.",
				};
			case "Can't find meta/_journal.json file":
				return {
					status: "migration_journal_missing",
					detail:
						"Drizzle could not find meta/_journal.json. Check MIGRATIONS_DIR and the packaged migration files.",
				};
		}
		if (
			error.message.startsWith("No file ") &&
			error.message.includes(" found in ") &&
			error.message.endsWith(" folder")
		)
			return {
				status: "migration_sql_missing",
				detail:
					"A SQL file listed in the migration journal is missing. Check MIGRATIONS_DIR and the packaged migration files.",
			};
		error = error.cause;
	}
	return {
		status: "unknown",
		detail: "Check PostgreSQL logs for the failed operation.",
	};
}
