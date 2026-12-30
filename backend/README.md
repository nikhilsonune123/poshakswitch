# PoshakSwitch backend

The backend is an Express 5 + TypeScript API using PostgreSQL through Prisma 7. It
provides authentication, owner-scoped health profiles, and versioned nutrition
assessments. The API is mounted under `/api`; versioned endpoints are under `/api/v1`.

## Setup and run

Use Node 24 and npm from the repository root for the documented setup. Stage 7C
was verified on Node 26.15.1 and npm 11.21.3 without changing the runtime baseline policy.

```sh
npm ci
```

The backend workspace loads `backend/.env` through `dotenv/config`. Configure:

```dotenv
DATABASE_URL=postgresql://<user>:<password>@localhost:5432/<database>
JWT_SECRET=<128 hexadecimal characters>
JWT_ACCESS_TOKEN_EXPIRES_IN=900
JWT_ISSUER=poshakswitch-local
JWT_AUDIENCE=poshakswitch-local-client
```

These are placeholders. `DATABASE_URL` points to the configured PostgreSQL database.
`JWT_SECRET` is a private, randomly generated 128-character hexadecimal signing secret.
`JWT_ACCESS_TOKEN_EXPIRES_IN` sets the lifetime in seconds (integer 1–900).
`JWT_ISSUER` and `JWT_AUDIENCE` are required nonempty strings used to sign and validate tokens.
`PORT` sets the HTTP port (default `5000`); `FRONTEND_URL` sets the allowed CORS origin
(default `http://localhost:5173`). Keep credentials and tokens out of source control and
use separate credentials for development and disposable tests.

After applying the migrations below, launch a development watcher or build and start
the compiled API:

```sh
npm run dev -w backend
npm run build -w backend
npm run start -w backend
```

The server verifies PostgreSQL connectivity before announcing readiness.
`GET http://localhost:5000/api/health` checks HTTP availability on the default port.
For direct launch from the root, load `backend/.env` explicitly with
`node --env-file=backend/.env backend/dist/server.js`.

## Database and Prisma

The schema is in `prisma/schema.prisma`, Prisma configuration in `prisma7.config.ts`,
and SQL migration history in `prisma/migrations/`. The generated Prisma client is written
to `src/generated/prisma/`; it is generated during backend postinstall and is not the
place for hand-written changes.

Regenerate the client after schema changes or if install scripts were skipped:

```sh
npm exec -w backend -- prisma generate --config prisma7.config.ts
```

For local development, apply migrations with:

```sh
npm exec -w backend -- prisma migrate dev --config prisma7.config.ts
```

Add a new migration for a schema change instead of rewriting migration history. If Prisma
asks to reset an existing database, stop and investigate the drift. Review
the root `AGENTS.md` before database operations. In particular, `User.id` is the internal
UUID; `User.userId` is a separate sequential integer. See the [database reference](../docs/database.md)
for schema relationships, migrations and constraints.

## API structure

- `src/app.ts` — Express middleware and route mounting.
- `src/server.ts` — environment loading, database connection and HTTP startup.
- `src/routes/` — route definitions and middleware ordering.
- `src/controllers/` — HTTP input/output handling.
- `src/services/` — application and transaction behavior.
- `src/repository/` — Prisma and SQL access.
- `src/validations/` — strict Zod request schemas.
- `src/calculations/nutrition/` — deterministic calculation functions.
- `src/policies/nutrition/` — eligibility and recommendation decisions.
- `src/mappers/` — persistence/domain to API result mapping.
- `tests/` — unit and integration tests.

Use `.js` suffixes in relative TypeScript imports for NodeNext compatibility. Start
with the [backend API reference](../docs/backend-api.md) and [architecture guide](../docs/architecture.md).
The [assessment API](../docs/nutrition-assessment-api.md) links to the calculation
methodology and policy.

## Checks and tests

```sh
npm run typecheck
npm run typecheck -w backend
npm run build -w backend
```

Tests use Node's built-in test runner with `tsx`; there is no npm `test` script.
To run the pure calculation and policy tests without database or JWT configuration,
from the repository root in PowerShell:

```powershell
$nutrition = Get-ChildItem backend/tests/nutrition.*.test.ts | ForEach-Object FullName
node --import tsx --test $nutrition
```

For the full suite, prepare a **separate local disposable PostgreSQL cluster**. Before
enabling either flag, verify the target's loopback address, distinct port and data
directory, disposable role and database name. The role needs `CREATEDB` and access to
the `postgres` maintenance database. Seed no development data. Apply the four existing
migrations to the database named `poshakswitch_dev` **inside the disposable cluster** for
the legacy HealthProfile fixture. Once the target is verified and `DATABASE_URL` is
set explicitly to it, replay SQL in directory order or use
`npm exec -w backend -- prisma migrate deploy --config prisma7.config.ts` against that
empty disposable database. The HealthProfile fixture imports the configured client directly
and rolls back its fixture transaction. The assessment, account, concurrency and source
startup tests create their own unique databases from `template0`, replay migrations,
verify the connection, and drop their databases after testing.

Set `DATABASE_URL` explicitly to the disposable database and supply synthetic values for
all JWT variables listed above. Do not load `backend/.env` or point the tests at any
development database. Use a temporary shell session so these settings do not carry over:

```powershell
$env:RUN_ASSESSMENT_DB_TESTS = '1'
$env:RUN_HEALTH_PROFILE_DB_TESTS = '1'
$files = Get-ChildItem backend/tests/*.test.ts | ForEach-Object FullName
node --import tsx --test --test-reporter=tap $files

# Strictly compile the tests separately; the backend build covers src/ only.
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck --types node backend/src/types/express.d.ts $files
```

Stop and remove only the disposable cluster and verify that fixture databases and test
processes were cleaned up. The full suite requires synthetic JWT settings even though
individual nutrition tests do not. Compiled startup can be checked with the backend
`start` script against the same verified isolated database.

**Stage 7C (`fd5be0c`):** 164 tests passed across 15 files (116 top-level, 48 nested);
zero failed, skipped or cancelled. Both opt-in suites ran. Root/workspace typechecks,
strict test compilation, both workspace builds, compiled `GET /api/health` (200) and
occupied-port handling (exit 1, `EADDRINUSE`) passed. Development data and user-ID
sequence were preserved; disposable resources were removed. See the [database baseline](../docs/database.md#applied-migrations).
The historical [Stage 7B report](../docs/stage-7b-remediation.md) records 163 tests
(116 top-level, 47 nested) for its earlier checkpoint; the difference is one nested
entry, whose exact historical identity was not established.

## Safety and domain constraints

- Authentication and authorization are enforced in middleware; preserve route ordering
  when modifying parsers or validators.
- User-owned profile and assessment data must remain scoped to the authenticated user.
- Assessment writes use expected revisions and transactions to prevent stale updates.
- Stored assessment results are versioned; do not recalculate historical results on read.
- Calculation eligibility is not clinical approval. Recommendation rules remain
  provisional and require professional review before public use.
