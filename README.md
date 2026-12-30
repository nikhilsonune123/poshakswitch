# PoshakSwitch

PoshakSwitch is a nutrition-management platform intended to help users understand and track
their health measurements and nutrition assessments over time. **Know Your Body** currently
provides a backend for accounts, health profiles, QUICK and DETAILED assessments, screening,
and versioned history. The React/Vite shell displays API health; account, dashboard and
assessment screens are planned. Personalized automated targets remain withheld under the
current provisional policy.

## Repository map

- `frontend/` — React 19, TypeScript 6, Vite 8 client.
- `backend/src/` — Express API, split into routes, controllers, services, repositories,
  validation, calculation and policy modules.
- `backend/prisma/` — PostgreSQL data model and ordered SQL migrations.
- `backend/tests/` — Node test-runner tests, including opt-in PostgreSQL integration tests.
- `docs/` — detailed API, calculation and recommendation-policy documentation.
- `AGENTS.md` — repository-specific development and verification notes for coding agents.

## Requirements and setup

The documented setup uses Node 24 and npm from the repository root. Stage 7C passed on
Node 26.15.1, npm 11.21.3, PostgreSQL 19.0 and Prisma 7.10.1. Install the shared workspace
dependencies with:

```sh
npm ci
```

Follow [backend setup](backend/README.md#setup-and-run) to configure a local PostgreSQL
database, apply migrations and supply the API environment. See [frontend development](frontend/README.md#development)
for `VITE_API_URL` and CORS configuration.

## Common commands

Run both applications:

```sh
npm run dev
```

Run one workspace:

```sh
npm run dev -w frontend
npm run dev -w backend
```

Verify the frontend:

```sh
npm run lint -w frontend
npm run build -w frontend
```

Typecheck both workspaces and build or start the compiled backend:

```sh
npm run typecheck
npm run build -w backend
npm run start -w backend
```

`npm run build` builds both workspaces. The [backend checks and tests](backend/README.md#checks-and-tests)
document the Node/tsx test commands, database isolation and the latest verified baseline:
164 tests passed across 15 files.

## API and domain notes

- API base path is `/api`; versioned routes are under `/api/v1`.
- Health check: `GET /api/health`.
- Authentication: `POST /api/v1/auth/login`.
- Health profiles: `/api/v1/health-profiles/me`.
- Assessments: `/api/v1/assessments` (create, list, read, update, calculate and finalize).
- The API uses owner-scoped access, strict request validation, assessment revisions and
  stored result/version metadata. Assessment calculations are provisional and are not
  medical advice or clinical approval.
- The Vite client uses `VITE_API_URL` (default `http://localhost:5000/api`). There is no
  configured Vite proxy.

| Reference | What it covers |
|---|---|
| [Backend API](docs/backend-api.md) | Endpoint index, health, account and HealthProfile contracts |
| [Assessment API](docs/nutrition-assessment-api.md) | Questionnaire fields, examples, revisions and history |
| [React integration](docs/frontend-integration.md) | Sessions, dashboard, forms, conflicts and result display |
| [Architecture and security](docs/architecture.md) | Request flow, backend layers and release risks |
| [Database](docs/database.md) | Models, ownership, migrations, constraints and verification baseline |
| [Calculation methodology](docs/nutrition-calculation-methodology.md) and [safety policy](docs/nutrition-recommendation-policy.md) | Formulas, screening, versioning and withholding |

The backend passed functional verification for development. Public deployment preparation,
deferred dependency remediation and professional review of the nutrition policies remain
pending.
