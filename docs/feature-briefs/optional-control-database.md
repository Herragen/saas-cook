# Single-database setup

With `CONTROL_DATABASE_URL` set, web and worker use the configured control database. If it is unset or blank, web uses `DATABASE_URL` and the worker uses its resolved `WORKER_DATABASE_URL` to read the control schema in the application database. Authorization still checks the published policy, readiness, installation binding, and recovery epoch on both RBAC and OpenFGA.

## Fresh installation

Leave both `CONTROL_DATABASE_URL` and `CONTROL_ADMIN_DATABASE_URL` blank. Run `bun run db:migrate`, `bun run bootstrap`, and `bun run authz:publish` with the usual installation ID and `MIGRATION_DATABASE_URL`. Bootstrap gives the application migrator ownership of the control schema and grants web and worker read access to the runtime records they need. Normal startup uses only the usual runtime credentials. For disposable RBAC development, start the application services with `docker compose -f infra/compose.yaml up -d --wait postgres mailpit storage`.

If you enable platform modules, both platform URLs can point to the application database with dedicated roles. A blank `LIFECYCLE_DATABASE_URL` or `JOURNAL_DATABASE_URL` uses the application's runtime credentials for that operation. Those credentials must have the corresponding lifecycle or journal privileges. The local PostgreSQL init script provisions the journal writer role for new containers. If you provision it later, run `bun run control:schema` with the migrator and both control URLs blank to grant it access to the control schema.

## Existing installation

Clearing the URL alone does not move existing control records. For a planned cutover, stop all web, worker, and operator processes against the installation. Take current backups, then have the database administrator copy the complete `control` schema from the live control store into the application database, including the current publication, journal, and approval records. Keep the existing installation ID and binding. The application migrator must own the copied schema and objects.

With both control URLs blank, run `bun run control:schema` to apply the local grants, then run `bun run authz:publish` to validate the existing binding and publication before restarting. If platform modules are enabled, repoint the journal writer to the new location before resuming traffic. Keep the previous backup protected. A missing publication or a binding, epoch, backend, or model mismatch fails readiness. Bootstrap still refuses to initialize existing application data as fresh.

## Recovery trade-off

The control records now share the application's backup and failure lifecycle. Restoring an older backup can roll back both the publication and the journal, so this mode cannot independently detect the rollback or replay deletions acknowledged after the backup. Keep the app and worker stopped after a restore until access and deletion state have been revalidated. Use a separate control database for the independent restore guarantees, signed recovery operations, and the separate Backoffice control configuration.
