# SpendWise — Browser-only Local Demo

SpendWise is a local expense tracker built with React and Vite. All application data is stored in the browser's `localStorage`; there is no backend, database, API server, login, or authentication.

> **Local demo only:** Do not use real private financial data. Data lives only in the current browser profile and is lost if you clear site data.

---

## 1. Prerequisites

- **Node.js 20+ and npm**
- A modern browser with `localStorage` enabled

Java, Maven, MySQL, Python, and any backend service are **not** required.

---

## 2. Install and start

From the repository root:

```bash
npm run dev:all
```

The command starts only the React/Vite frontend. If `frontend/node_modules` is missing, it installs the frontend dependencies first. It does not start Spring Boot, MySQL, or any Python process.

Stable development URL:

- **http://localhost:5173**

Press `Ctrl+C` to stop the server.

You can also run the frontend directly:

```bash
cd frontend
npm install
npm run dev
```

---

## 3. Data storage and backups

- Storage key: **`spendwise:data:v1`**
- Stored records: transactions, categories, budgets, savings goals, and the local user/preferences profile.
- New record IDs are UUID strings.
- Default categories are seeded only when they are missing. Existing data is never overwritten or reset on startup.
- Corrupt or unreadable saved data is moved to a quarantine key instead of being silently discarded, and an in-app warning appears.
- Changes made in another tab are picked up through the browser `storage` event.

Use **Backup & restore** in the sidebar to:

- export all data as a versioned JSON backup with an export timestamp;
- validate a backup file before replacing anything;
- confirm the replacement before it is applied.

Malformed JSON, unsupported backup versions, and structurally invalid backups are rejected. Imports never merge silently.

> Clearing browser site data removes SpendWise data. Export a backup first.

No passwords, tokens, credentials, or secrets are stored.

---

## 4. Scripts

| Command | Purpose |
|---|---|
| `npm run dev:all` | Start the Vite frontend at `http://localhost:5173` |
| `npm run build:frontend` | Build the production frontend |
| `npm run test:storage` | Run the browser-storage test suite with Node's test runner |
| `cd frontend && npm run lint` | Lint the frontend |
| `cd frontend && npx playwright test` | Run the existing Playwright end-to-end tests |

---

## 5. Project layout

- `frontend/` — active React/Vite application.
  - `src/services/storage/` — localStorage persistence, repositories, analytics, reporting, validation, and backup/restore.
  - `src/pages/`, `src/components/`, `src/styles/` — existing UI, routes, and styling.
  - `e2e/` — Playwright tests.
- `scripts/dev-all.js` — frontend-only development startup.
- `frontend/tests/` — browser-storage unit tests run with Node's test runner.

---

## 6. Troubleshooting

| Symptom | Action |
|---|---|
| `Browser storage is unavailable` | Allow site data for `localhost`, disable private browsing, then reload. |
| `Browser storage is full` | Export a backup, delete some records, or free browser storage space. |
| Data disappeared after clearing browser history | Site data was cleared. Restore a JSON backup if you have one. |
| Backup rejected | Confirm it is a SpendWise JSON backup with supported `storageVersion` 1 and valid records. |
| `Port 5173 is already in use` | Stop the process using the port, or run Vite on another port. |
| Blank page after an update | Stop the server, run `npm install` in `frontend/`, and start `npm run dev:all` again. |
