# PoshakSwitch frontend

The frontend is a React 19 + TypeScript application built with Vite. At present, the
implemented UI is a small connection-status screen that calls the backend health
endpoint; authentication, health-profile, and assessment screens are not yet implemented.

## Development

From the repository root, install dependencies and start the frontend:

```sh
npm ci
npm run dev -w frontend
```

Vite defaults to `http://localhost:5173`. To run the frontend and backend together, use
`npm run dev` from the root. The frontend expects the API base URL in `VITE_API_URL`,
which includes `/api` and defaults to `http://localhost:5000/api`. For example, a local
`frontend/.env.local` can contain:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

The backend must allow the frontend origin through `FRONTEND_URL` (default
`http://localhost:5173`). There is no Vite development proxy configured.

## Checks

Run these commands from the repository root:

```sh
npm run lint -w frontend
npm run build -w frontend
```

The build runs TypeScript project checks before producing Vite assets in `frontend/dist/`.
Use `npm run dev -w frontend` for hot-reload development and `npm run preview -w frontend`
to preview a production build locally.

## Code map

- `src/App.tsx` — current connection-status UI.
- `src/services/api.ts` — API base URL and health request.
- `src/main.tsx` — React entry point.
- `src/index.css` and `src/App.css` — global and app styles.
- `public/` — static assets copied into the built application.

Keep API calls in `src/services/` rather than embedding fetch behavior in UI components.
The [React integration guide](../docs/frontend-integration.md) covers the planned account,
dashboard, profile and assessment UI flows against the implemented
[backend API](../docs/backend-api.md). Authentication and assessment screens are not
part of the current client.
