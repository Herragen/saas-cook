# Authorization backend setup and migration

Customer installations use the same organization and scoped Project permissions
with either the built-in RBAC evaluator or contextual OpenFGA. PostgreSQL is the
source of memberships, teams and grants. Backend choice is installation-wide,
server-only and persisted independently of the application database.

## Fresh installation

The default is `AUTHORIZATION_BACKEND=rbac`. Leave `OPENFGA_API_URL` unset. Start
local services with `bun run services:up`, apply reviewed SQL with
`bun run db:migrate`, then initialize using `bun run bootstrap`. Supply the
restricted migration and independent control-admin credentials only to commands.
Web and worker receive their own restricted credentials and the same backend
configuration. `bun run authz:validate` validates the selected backend's policy;
`bun run authz:publish` verifies an existing ready installation without resetting it.

For OpenFGA, set both `AUTHORIZATION_BACKEND=openfga` and `OPENFGA_API_URL` before
bootstrap. `services:up` then includes the optional `openfga` Compose profile.
`COMPOSE_PROFILES=openfga` can start it for integration testing or optional
backoffice regardless of the customer backend. The independent control database
is required for both modes. RBAC does not require an OpenFGA service or datastore.

Runtime configuration must match the independent backend publication. There is
no automatic fallback. Missing/mismatched publication, generation, policy or
recovery epoch fails closed. Existing installations are classified as OpenFGA by
the additive schema upgrade; omitting the new runtime variable does not convert
their authorization. Set it explicitly to `openfga` when upgrading them.

## Existing-installation deployment order

1. Stop and isolate all old web, worker, scheduled-command and backoffice processes.
   Retain independent evidence of this isolation. Never run a mixed-version switch.
2. Run application migrations through `0029_backoffice_authorization_compatibility` using
   the dedicated application migrator. Applied history is unchanged.
3. Apply independent schema updates with `bun run control:schema` using its
   control-admin credentials. This preserves backend, epochs and readiness; it
   does not recover restored data or grant access. Existing OpenFGA installations
   using predecessor policy hashes must complete their supported `authz:upgrade`
   before switching backends.
4. Keep `AUTHORIZATION_BACKEND` equal to the recorded source backend. Configure the
   target OpenFGA endpoint if switching to OpenFGA, then run the preflight:

   ```sh
   bun run authz:switch --to openfga --dry-run
   ```

   Dry run checks source bindings, source readiness and target service reachability
   without creating a store or changing publication. Full model publication and
   allow/deny validation happen during execution. Preflight is not a permanent
   authorization receipt or a substitute for process isolation.
5. Execute the controlled switch with an incident/change reference:

   ```sh
   bun run authz:switch --to openfga --isolation-evidence change-12345
   ```

   The command uses dedicated migrator/control-admin pools, serializes against
   bootstrap/upgrade/recovery, drains the global application fence, validates the
   target model, records the transition and closes serving. It updates all source
   bindings and the application generation in one application transaction, then
   completes independent publication and its audit receipt in one control
   transaction. No cross-database atomic transaction is assumed.
6. Set `AUTHORIZATION_BACKEND=openfga` in every customer runtime and command
   configuration. Verify `authz:publish`, web readiness and worker readiness, then
   start the new processes. Keep command-only credentials out of runtime images.

Use `--to rbac` for the reverse switch; an OpenFGA endpoint is not needed to switch
to RBAC. The fixed policy must be current and representable by both backends.
Unfinished model upgrades, recovery-required state and unknown policy hashes
reject the operation. Never use a backend switch to repair restored data.

If interrupted after serving closes, it remains closed. Retry the same target
with the source backend configuration and isolation evidence. The independent
receipt determines whether the application transaction committed; an already
applied cutover is verified rather than repeated. A different target is rejected
while a transition is pending. Do not manually edit readiness or generation.

If the final response was lost, the same command with the original source
configuration confirms completion when the active publication matches its
completed receipt and the application bindings are ready.

If application data is lost during a pending switch, signed full application recovery can abort that transition, retain the independent source backend, and consume the failed target generation. FGA-only recovery cannot resolve an interrupted switch. Switching to the already active backend is a no-op. Backend switching preserves
credentials, recovery epochs, grants and business data; it advances a separate
authorization generation. Rollback after a completed switch uses another explicit
switch and advances that generation again.

## Recovery and optional backoffice

Application restore still invalidates historical credentials and grants and
requires independent journal replay and signed security revalidation. Recovery
publishes the backend and generation retained by the independent control store,
including when the restored application's metadata predates a backend switch.
RBAC recovery performs no OpenFGA calls. FGA-only recovery is supported only when
OpenFGA is the active customer backend. See [recovery](../phase6/recovery.md).

Backoffice retains separate staff identity and its own OpenFGA publication. It
can coexist with a customer RBAC installation, but still requires OpenFGA. Do not
route staff authority through customer organization roles.

## Verification

`bun run test:integration` includes live policy parity, both-direction switches,
interrupted application/control publication, stale runtime mode, RBAC without
HTTP, both-backend resource/key-expiry suites and both-backend recovery. Existing
OpenFGA outage and late-response suites remain enabled. Browser setup defaults to
RBAC; use `E2E_AUTHORIZATION_BACKEND=openfga bun run test:e2e` for OpenFGA. CI runs
both browser configurations. Image acceptance verifies the established OpenFGA
path and a separately bootstrapped RBAC web/worker runtime with no OpenFGA URL.

Integration tests need the optional OpenFGA profile even when local development
uses RBAC: `COMPOSE_PROFILES=openfga bun run services:up`.
