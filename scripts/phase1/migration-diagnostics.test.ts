import { execFileSync } from "node:child_process";
import { DatabaseError } from "pg";
import { expect, it } from "vitest";
import { migrationFailure } from "./migration-diagnostics";

it.each([
	["missing", ""],
	["invalid", "synthetic-private-url"],
])("reports a %s migration URL by field name", (reason, url) => {
	expect(() =>
		execFileSync(
			process.execPath,
			["--import", "tsx", "scripts/phase1/command.ts", "migrate"],
			{
				env: {
					PATH: process.env.PATH,
					NODE_ENV: "test",
					MIGRATION_DATABASE_URL: url,
				},
				stdio: "pipe",
				encoding: "utf8",
			},
		),
	).toThrow(`MIGRATION_DATABASE_URL (${reason})`);
});

it("explains a wrapped PostgreSQL failure without quoting SQL, parameters, or driver messages", () => {
	const databaseError = new DatabaseError("private driver detail", 0, "error");
	databaseError.code = "28P01";
	const error = new Error("failed SQL with private parameters", {
		cause: databaseError,
	});
	expect(migrationFailure(error)).toEqual({
		status: "28P01",
		detail:
			"PostgreSQL rejected the password. Check the credentials in MIGRATION_DATABASE_URL. (SQLSTATE 28P01)",
	});
	expect(
		migrationFailure(new Error("postgres://private:secret@localhost")),
	).toEqual({
		status: "unknown",
		detail: "Check PostgreSQL logs for the failed operation.",
	});
});
