import { fileURLToPath } from "node:url";
import { DrizzleQueryError } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool, type PoolClient } from "pg";

const migrationSteps = {
	connect: "connect to PostgreSQL",
	role: "verify the dedicated saas_cook_migrator role",
	lock: "acquire the migration lock",
	sql: "apply schema migrations",
};
type MigrationLocation = { journalEntry: number; statement: number };

function locateStatement(
	folder: string,
	error: unknown,
): MigrationLocation | undefined {
	if (!(error instanceof DrizzleQueryError)) return;
	try {
		let location: MigrationLocation | undefined;
		for (const [index, migration] of readMigrationFiles({
			migrationsFolder: folder,
		}).entries()) {
			for (const [statement, sql] of migration.sql.entries()) {
				if (sql !== error.query) continue;
				if (location) return;
				location = { journalEntry: index + 1, statement: statement + 1 };
			}
		}
		return location;
	} catch {
		// Diagnostics must preserve the original failure if files changed or became unreadable.
		return;
	}
}

/** Identifies the failed migration step while retaining the underlying error as its cause. */
export class MigrationError extends Error {
	constructor(
		readonly step: keyof typeof migrationSteps,
		cause: unknown,
		readonly location?: MigrationLocation,
	) {
		super(migrationSteps[step], { cause });
	}
}

/**
 * Apply reviewed schema migrations under the dedicated one-off migrator role.
 * @param options - Migration database URL and optional directory containing the Drizzle journal and SQL.
 * @throws {MigrationError} If connecting, checking the role, locking, or applying the migrations fails.
 */
export async function runMigrations(options: {
	databaseUrl: string;
	migrationsFolder?: string;
}): Promise<void> {
	const migrationsFolder =
		options.migrationsFolder ??
		fileURLToPath(new URL("../migrations", import.meta.url));
	const pool = new Pool({
		connectionString: options.databaseUrl,
		max: 1,
		connectionTimeoutMillis: 5_000,
	});
	let client: PoolClient | undefined;
	let step: MigrationError["step"] = "connect";
	try {
		client = await pool.connect();
		step = "role";
		const role = await client.query<{ current_user: string }>(
			"SELECT current_user",
		);
		if (role.rows[0]?.current_user !== "saas_cook_migrator")
			throw new Error(
				"Migrations require the dedicated saas_cook_migrator role",
			);
		step = "lock";
		// A bounded lock prevents competing deployment commands from applying DDL.
		await client.query("SET lock_timeout = '30s'");
		await client.query("SELECT pg_advisory_lock(1849202601)");
		step = "sql";
		await migrate(drizzle(client), { migrationsFolder });
	} catch (error) {
		throw new MigrationError(
			step,
			error,
			step === "sql" ? locateStatement(migrationsFolder, error) : undefined,
		);
	} finally {
		if (client) {
			await client
				.query("SELECT pg_advisory_unlock(1849202601)")
				.catch(() => {});
			client.release();
		}
		await pool.end();
	}
}
