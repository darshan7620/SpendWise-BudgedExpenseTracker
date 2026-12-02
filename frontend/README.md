# SpendWise frontend

React 19 + Vite SPA for the SpendWise expense tracker. All data is persisted in the browser under `spendwise:data:v1`; there is no backend or database.

## Scripts

- `npm run dev` — start Vite on `http://localhost:5173`
- `npm run build` — production build check into `dist/`
- `npm run lint` — Oxlint checks
- `npm run test:storage` — storage, analytics, and backup/restore tests
- `npx playwright test` — E2E checks (Vite must be running; system Chrome required)

## Local demo

All screens are directly accessible. This is a local development/demo build; do not expose it publicly or use it for real private financial data.
