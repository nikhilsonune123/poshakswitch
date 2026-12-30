# Project architecture and change guide

This document is a code-navigation guide. For exact request and response contracts, use
the [backend endpoint index](backend-api.md) and [assessment API reference](nutrition-assessment-api.md). For formula details
and provisional product rules, use the [calculation methodology](nutrition-calculation-methodology.md)
and [recommendation policy](nutrition-recommendation-policy.md).

## Runtime shape

```mermaid
flowchart LR
    Client["Client / React health shell"] -->|HTTP| App["Express app and routers"]
    App --> Controller["Controllers"]
    Controller --> Service["Services"]
    Service --> Repo["Repositories"]
    Repo --> Prisma["Prisma Client and PrismaPg"]
    Prisma --> DB[(PostgreSQL)]
    Service --> Engine["Pure nutrition orchestration"]
    Engine --> Math["Calculation helpers"]
    Engine --> Policy["Eligibility and recommendation policies"]
```

The frontend currently calls only the health endpoint, through
`frontend/src/services/api.ts`. The backend starts in `backend/src/server.ts`, checks the
database connection, then listens. `backend/src/app.ts` assembles middleware and mounts
routers. API routes are versioned below `/api/v1`; the health endpoint is `/api/health`.

## Backend request path

Typical protected operations follow this sequence:

1. `backend/src/routes/` mounts route-specific middleware and controller handlers.
2. `backend/src/middlewares/` authenticates users, authorizes roles, parses JSON and runs
   validation where appropriate.
3. `backend/src/validations/` defines strict Zod request schemas.
4. `backend/src/controllers/` translates HTTP requests into service calls and response
   envelopes.
5. `backend/src/services/` owns application behavior and transaction boundaries.
6. `backend/src/repository/` performs data access with Prisma and, where required, SQL.

```mermaid
sequenceDiagram
    participant C as HTTP client
    participant A as App and router
    participant M as Route middleware
    participant S as Controller and service
    participant D as Repository and database
    C->>A: Request
    A->>M: Match route after versioned cache header and CORS
    M->>D: Verify bearer identity against active account when protected
    M->>M: Authorize role where required, parse and validate
    alt Request accepted
        M->>S: Validated data and authenticated identity
        S->>D: Read or perform transactional operation
        D-->>S: Selected fields
        S-->>C: Mapped response and HTTP status
    else Request rejected
        M-->>C: Validation response or centralized error handler
    end
```

Protected user, profile and assessment writes authenticate before parsing their bodies.
The app's centralized error handler translates `AppError` to its status and safe
message and returns a generic `500` for unexpected errors. Zod body errors are returned
directly with field details. The public health route has no database query; login uses
the shared JSON parser.

Keep transport concerns in routes/controllers and persistence concerns in repositories.
Use services for lifecycle rules and orchestration. Preserve the `.js` suffix on relative
backend imports: the backend is TypeScript using NodeNext module resolution.

## Assessment calculation path

`NutritionAssessment` records are owned through a user's `HealthProfile`. Creating an
assessment snapshots demographic values; later profile edits do not rewrite that
snapshot. Draft edits use `expectedRevision` and increment the revision. Calculation
persists one result for the current assessment revision; finalization recalculates and
freezes the draft in one transaction.

The calculation and policy layers are deliberately separated:

- `backend/src/calculations/nutrition/` contains mathematical functions and the pure
  `calculateNutritionAssessment` orchestration entry point.
- `backend/src/policies/nutrition/` applies input readiness, screening, eligibility and
  recommendation decisions.
- `backend/src/mappers/` converts persisted records and calculation results to API data.
- `backend/src/constants/` contains shared activity and nutrition constants.

Do not treat `ELIGIBLE` as clinical clearance. Current energy suitability rules are
provisional/unassessed; automated targets are withheld for non-eligible results. Review
the policy documents and related tests before changing thresholds, warning precedence,
or recommendation output. Preserve historical results: reads should not silently
recalculate stored records. The service maps the locked assessment snapshot to engine
inputs, passes the output through fixed-scale result mapping and persists it with its
revision and versions. The response mapper exposes only selected metadata.

## Configuration

`server.ts`, JWT utilities, and the database configuration load environment settings via
`dotenv/config`. JWT configuration is validated at import time. Runtime database access
uses `@prisma/adapter-pg` and the generated client in `src/config/database.ts`; the
Prisma CLI uses `backend/prisma7.config.ts`. See [backend setup](../backend/README.md#setup-and-run)
for environment variables and commands.

## Data and migration rules

The Prisma schema is `backend/prisma/schema.prisma`; generated client output is
`backend/src/generated/prisma/` and should be regenerated after schema changes. SQL
migrations in `backend/prisma/migrations/` are the database history. Add a new migration
for schema changes; do not edit already-applied migrations as a substitute. Keep the
sequence migration's `User.userId` behavior intact.

`User.id` is the internal UUID and assessment ownership/JWT subject. `User.userId` is a
separate sequential integer. Do not conflate them.
See the [database reference](database.md) for the entity diagram and verified constraints.

## Tests and verification

Tests live in `backend/tests/` and use Node's built-in test runner through `tsx`. Pure
calculation tests are generally database-free. HTTP, account, and concurrency suites
may create disposable PostgreSQL databases and require the relevant opt-in environment
flags; read fixture setup and test comments before running them. Never point destructive
integration fixtures at a valuable development database.

For a focused change, run the relevant test file(s) and workspace checks. Use the
[backend verification guide](../backend/README.md#checks-and-tests) for test commands,
isolation requirements and the Stage 7C baseline.

## Security controls and boundaries

- Passwords are stored as Argon2id hashes (memory cost 19,456 KiB, time cost 2,
  parallelism 1). The API verifies credentials only for active, non-deleted accounts.
- Access tokens use HS256; verification checks the algorithm, issuer, audience,
  expiry/age and UUID subject. `authenticate` reloads the user and role from storage
  on each protected request. `authorize` enforces route roles. Directory access is
  distinct from owner-only profile and assessment access, which applies even to ADMIN.
- Client-supplied ownership fields do not confer access. Soft deletion blocks protected
  requests and login; active-owner locks coordinate health writes with account closure.
- Preserve active-account checks, role authorization, strict validation, safe errors and
  `Cache-Control: no-store` for versioned API responses.
- Revision checks and assessment-row locks serialize draft writes, and finalization
  requires a matching result. The SQL constraints and API guards preserve row integrity,
  prevent finalized API edits and withhold stale draft results.
- The [recommendation gate](nutrition-recommendation-policy.md) prevents new personalized
  targets without approved bounds; public metadata omits candidate parameters.
- Do not log credentials, tokens, sensitive profile data or raw medical notes.
- Do not present provisional calculations as diagnosis, medical advice or clinical
  approval.
- Do not change database history, clinical policy or deployment posture without explicit
  scope and appropriate review.

### Deferred dependency findings

Stage 7B.2 reported seven published advisories affecting the following installed packages.
This is historical assessment evidence, not a fresh audit or a finding that the HTTP API
can be exploited. Remediation was deferred and is outstanding before public production
deployment.

| Finding | Reported version / severity | Reported advisory IDs and context |
|---|---|---|
| D01 `cross-spawn` | `7.0.6`, critical overall | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f); Windows process tooling via Argon2 installation, Prisma dev tooling and ESLint |
| D02 `effect` | `3.20.0`, high | [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw); Prisma CLI configuration |
| D03 `minimatch` | `11.0.9`, low and moderate | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w), [GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr); frontend lint tooling |
| D04 `mysql2` | `3.24.4`, high | [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9); Prisma CLI dependency, separate from the application's PostgreSQL driver |

The production-filtered npm graph retained the Prisma CLI chain through the client's
optional peer. Presence in that graph was distinguished from runtime reachability.
Stage 7C passed functional verification; it did not certify production security,
deployment readiness or clinical validity.
