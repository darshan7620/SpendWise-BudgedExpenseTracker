# SpendWise frontend

React 19 + Vite 8 SPA for the SpendWise expense tracker.

## Scripts

- `npm run dev` — start Vite on `http://localhost:5173`
- `npm run build` — local build check into `dist/`
- `npm run lint` — Oxlint checks
- `npx playwright test` — E2E checks (backend and frontend must both be running; system Chrome required)

`frontend/.env` may set `VITE_API_BASE_URL` (default `http://localhost:8080/api/v1`).

## Local demo

All screens are directly accessible. This is a local development/demo build; do not expose it publicly or use it for real private financial data.
