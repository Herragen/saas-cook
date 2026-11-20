# Authorization backend extension — local verification

Date: 2026-11-20. Branch: `codex/optional-openfga-rbac`. Implementation fingerprint:
`48bd9dc58f38295f5e995bd858d6f7bcf9a3511ad3a686514d228e9d541fe479`.
The fingerprint covers implementation/configuration/tests and excludes evidence
and documentation. Local Node 24.19.0 / Bun 1.4.2; real disposable PostgreSQL and
OpenFGA from the pinned Compose configuration. No production installation was
migrated. The independent control store remains mandatory.

## Scope verified

- Fixed organization roles and scoped Project roles/grants, explicit denial
  precedence and the owner/admin exception; RBAC/OpenFGA decision parity.
- Fresh RBAC initialization and resource operations with authorization HTTP
  disabled; conditional configuration validation and runtime mode mismatch.
- Real-service resource and API-key behavior under both implementations,
  including same-tenant restrictions, scopes, revocation, membership/session/key
  expiry and the final transaction-wide guard across later list batches/SQL.
- Both-direction switches preserving memberships/grants and recovery epochs,
  read-only preflight, unavailable target rejection, stale runtime rejection,
  interrupted application/control cutover and idempotent retries.
- Signed application recovery under both backends, intact-store FGA-only
  recovery, and full recovery aborting a failed backend transition. RBAC recovery
  has no OpenFGA endpoint; historical credentials/grants do not regain authority.
- Fresh and populated preceding-schema upgrades, unchanged applied migration
  history, forced RLS and restricted roles; explicit additive backoffice schema
  compatibility without changing its separate staff policy.

## Commands and evidence

Logs and diagnostic artifacts are retained under ignored `artifacts/rbac/`.

| Check | Local result |
| --- | --- |
| `bun run check` | Passed; four existing informational style notices outside this change |
| `bun run typecheck` | Passed |
| `bun run knip` | Passed |
| `bun run test:unit` | Passed: 194 tests in 38 files |
| `bun run skills:check --static --base main` | Passed, including applied migration history |
| `bun run authz:validate` with each backend explicitly selected | Both passed |
| `bun run build` | Passed, without live application credentials |
| `bun run storybook:build` | Passed |
| `E2E_AUTHORIZATION_BACKEND=openfga bun run test:e2e` | Full run passed |
| Default RBAC `bun run test:e2e` | Every spec exercised; avatar lost-response test failed once, then the complete personal-settings spec passed on focused rerun |
| `bun run image:build`, then `bun run test:image` | Passed on Linux arm64, including packaged RBAC bootstrap and combined health without an OpenFGA URL |
| Dependency vulnerability scan with checksum-verified Trivy 0.69.3 | Blocked: three high/critical findings in unchanged dependencies |
| Image vulnerability scan with Trivy 0.69.3 | Blocked: high-severity `CVE-2026-85091` in the unchanged pinned runtime image's `zlib1g` package |
| `bun run test:integration` | Passed: 275 tests in 41 files against the final implementation |

Initial broad runs exposed missing backend settings in manually assembled worker
and browser fixture environments, an SQL NULL comparison in API-key authentication,
and the exact backoffice schema gate. These were corrected without dropping
assertions or skipping suites. A recovery run started before the final source
update failed; its focused rerun passed. Superseded build/browser runs were stopped
and corrected runs used separate logs. Retain these diagnostics alongside the
final run rather than treating them as passing evidence.

## Release limits

This record is local application evidence. Hosted CI, isolated live-agent behavior
evaluations and fresh full authorization/sustained-image performance benchmarks
were not executed here. Previous phase performance and acceptance records remain
historical and do not automatically accept this extension. Backoffice retains its
own OpenFGA dependency; its existing staff boundary suites are included in the
integration run. No zero-downtime backend switch or custom-role policy is claimed.

## Dependency scan blocker

The current vulnerability database reports `CVE-2026-114607` (critical) and
`GHSA-r4xp-prcw-77qf` (high) in Better Auth 1.7.5, and `CVE-2026-116689` (high) in
follow-redirects 1.16.1. These versions and `bun.lock` are unchanged by this feature.
No exception or policy bypass was added. Release remains blocked under
`security/README.md`; dependency and pinned runtime-image remediation require separate reviewed upgrades. The image scan additionally reports high-severity `CVE-2026-85091` in `zlib1g` (`1:1.3.dfsg+really1.3.1-1+b1`).
The initial scanner invocation failed because Trivy was absent; the recorded scan
used the official, checksum-verified temporary 0.69.3 executable.

Verified application image:
`sha256:d438158952c4dd6cb506cac741ef5ebecb8f6c670c28d7db2d2a1e03d843edd3`.
Its implementation label matches the fingerprint above. Only local Linux arm64
image acceptance is claimed; other architectures and hosted CI remain unrun.
