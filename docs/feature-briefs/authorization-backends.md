# Configurable authorization backends

The customer application supports installation-wide scoped RBAC and contextual
OpenFGA with identical permissions. Fresh installations default to RBAC. Existing
installations remain OpenFGA until an explicit maintenance-window transition.
PostgreSQL owns memberships, teams and grants in both modes. No permission tuples
are persisted in OpenFGA.

## Permission contract

Organization roles are owner, admin, member and billing. Active verified members
can read their organization. Owner/admin can manage it; only owners can transfer
ownership; owner/billing can manage billing. Every role except billing can create
Projects. Team reads require team membership or organization administration;
team management requires organization administration.

Project viewer grants allow read; editor grants add update; manager grants add
manage, share, delete and restore. Direct and same-tenant team grants combine.
Explicit denied grants override positive grants except for organization owners
and admins, who retain Project content administration. Billing users can receive
explicit Project grants. Service accounts receive explicit grants and declared
organization capabilities, further restricted by current API-key scopes.

Both evaluators receive only trusted, bounded source snapshots. The shared
boundary enforces active identities/memberships/keys, tenant constraints, MFA,
expiry, resource lifecycle, locks, source revisions and recovery readiness.
The final transaction-wide expiry guard remains mandatory for both backends.
Unknown permissions, unsupported resources and oversized contexts fail closed.

## Installation and compatibility

The independently stored backend, policy fingerprint and authorization generation
must match runtime configuration. Backend mismatch or unavailable OpenFGA never
falls back to another evaluator. Keep independent recovery epochs, readiness,
deletion journals and signed operator authority in RBAC mode.

Add migrations; preserve applied SQL and published models. Existing installations
are explicitly classified as OpenFGA, including interrupted initialization.
Switching backends is a resumable, audited, privileged maintenance operation:
validate source and target, stop/isolate old processes, close serving, drain work,
update application bindings, publish the new generation, verify, then resume.
Do not rotate recovery epochs or recreate grants during a normal backend switch.
Do not permit switching during recovery or an incomplete model upgrade.

The optional backoffice retains its separate OpenFGA policy and staff identity.
It can use a customer installation running RBAC but still requires OpenFGA itself.
Custom roles, arbitrary relationship graphs and live zero-downtime switching are
outside this change. Future policies must preserve parity or explicitly reject
switches to backends that cannot represent them.

## Review and evidence

Four commits: permission contract/adapter; RBAC/fresh installation; transitions
and recovery; deployment, documentation and acceptance evidence. Verify fresh and
previous-schema upgrades, both policy implementations, revocation/expiry races,
service scopes, interrupted transitions, mismatched processes, restore safety and
an RBAC runtime with OpenFGA absent. Record executed checks separately from pending
release gates; configured CI is not evidence of execution.
