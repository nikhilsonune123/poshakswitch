# PoshakSwitch

## Run and verify

- Use Node 24 and npm from the repository root for the documented setup (`npm ci`; one lockfile for both workspaces). Stage 7C passed on Node 26.15.1 with npm 11.21.3; runtime standardization is still pending. `npm run dev` starts both; use `npm run dev -w frontend` or `npm run dev -w backend` to run one workspace.
- `npm run typecheck` checks both workspaces; use `npm run typecheck -w frontend` or `npm run typecheck -w backend` for either one. The frontend uses `tsc -b` and can write ignored build metadata. Build with `npm run build` or the workspace equivalent. Lint with `npm run lint -w frontend`.
- Backend tests use Node's test runner via `tsx`. See [backend checks and tests](backend/README.md#checks-and-tests) for the Stage 7C baseline (164 passing across 15 files) and safe commands. Run database suites only on a separately verified disposable PostgreSQL cluster. The HealthProfile fixture requires a database named `poshakswitch_dev` **inside that disposable cluster**; never load the real development `.env` for those tests.
- For a DB-free HTTP smoke test, use `node --import tsx` to import the default Express app from `backend/src/app.ts` and listen on a temporary port. Set synthetic JWT config and a dummy PostgreSQL URL before importing; `GET /api/health` should return 200 and `POST /api/v1/auth/login` with JSON `{}` should return 400 without querying the DB.

## Runtime and database

- `backend/src/server.ts` checks PostgreSQL before listening. Workspace scripts load `backend/.env` via `dotenv/config`; when launching directly from the root, pass `--env-file=backend/.env` to Node or set the variables yourself. Even importing `app.ts` requires `DATABASE_URL`, `JWT_SECRET` (128 hex characters), `JWT_ACCESS_TOKEN_EXPIRES_IN` (integer seconds, 1–900), and nonempty `JWT_ISSUER` and `JWT_AUDIENCE`.
- The frontend currently only calls health via `frontend/src/services/api.ts`. There is no Vite proxy: `VITE_API_URL` includes `/api` (default `http://localhost:5000/api`); Express CORS uses `FRONTEND_URL` (default `http://localhost:5173`). See the [API index](docs/backend-api.md) and [React integration guide](docs/frontend-integration.md).
- Backend TypeScript uses NodeNext: keep `.js` suffixes on relative imports. Prisma generates into the ignored `backend/src/generated/prisma/` during `postinstall`; after a schema change or an install that skipped scripts, run `npm exec -w backend -- prisma generate --config prisma7.config.ts`.
- Run migrations against a local PostgreSQL database with `npm exec -w backend -- prisma migrate dev --config prisma7.config.ts`. Apply the SQL history in `backend/prisma/migrations/`: it includes a custom sequence migration that sets a minimum next `user_id` of 100001 while preserving existing sequence progress.
- `User.id` is the internal UUID used as the JWT subject; `User.userId` is a separate sequential integer. `authenticate` reloads the active user and attaches both IDs and the current role to `req.user`.
