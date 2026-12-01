import { setTimeout } from "node:timers/promises";
import { escapeIdentifier, type Pool } from "pg";

/**
 * Capture a relation's rows and column names before an upgrade. Pass a fixed
 * SQL relation name and, for multiple rows, an ordering column. The returned
 * reader queries the same columns on the same pool after the upgrade, so added
 * columns are allowed and missing predecessor columns still fail the query.
 * The snapshot and reader both propagate database errors.
 */
export async function captureMigrationRows(
	pool: Pool,
	relation: string,
	orderBy?: string,
) {
	const from = orderBy
		? `FROM ${relation} ORDER BY ${escapeIdentifier(orderBy)}`
		: `FROM ${relation}`;
	const { fields, rows } = await pool.query(`SELECT * ${from}`);
	const columns = fields.map(({ name }) => escapeIdentifier(name)).join(", ");
	return {
		rows,
		read: async () => (await pool.query(`SELECT ${columns} ${from}`)).rows,
	};
}

/** Drop only a generated disposable database, after its clients have disconnected. */
export async function dropTestDatabase(admin: Pool, name: string) {
	if (!/^[a-z][a-z0-9_]{0,29}_[a-f0-9]{32}$/.test(name))
		throw new Error("Expected a generated test database name");
	// pg Pool.end() can resolve before PostgreSQL observes every socket closing.
	// FORCE races those sockets and emits unhandled 57P01 errors in the test process.
	const deadline = performance.now() + 5_000;
	while (true) {
		const result = await admin.query(
			"SELECT count(*)::int AS connections FROM pg_stat_activity WHERE datname=$1",
			[name],
		);
		if (result.rows[0].connections === 0) break;
		if (performance.now() >= deadline)
			throw new Error("Disposable database still has open connections");
		await setTimeout(10);
	}
	// A leaked/reconnecting client must fail cleanup rather than be force-killed.
	await admin.query(`DROP DATABASE IF EXISTS ${name}`);
}
