# SpendWise — Local Development

SpendWise is a local demo expense tracker: a Spring Boot REST API with a React/Vite frontend for transactions, categories, budgets, savings goals, dashboards and reports.

> **Local demo only:** SpendWise has **no login or authentication**. Do not expose it publicly or use it for real private financial data.

---

## 1. Prerequisites

Install these before starting:

- **Java 21**
- **Maven 3.9+** (or the included `backend-spendWise/mvnw` wrapper)
- **Node.js 20+ and npm**
- **MySQL Server 8.x**, running and reachable with an account that can create databases
- **MySQL command-line client** (`mysql.exe`) on `PATH`, or in a standard MySQL Server installation directory

On Windows, start the `MySQL80` service first if it is stopped (Services → MySQL80 → Start, or `net start MySQL80` as administrator). The startup command checks MySQL connectivity; it does not install MySQL or start the service automatically.

---

## 2. Open in VS Code

1. Open Visual Studio Code.
2. Open the `D:\SpendWise` folder.
3. Open the integrated terminal (`Ctrl+``).
4. Work from the repository root.

The included `.vscode` settings, tasks and optional Spring Boot debug launch configuration are local-development only.

---

## 3. Environment configuration

1. Copy the template:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Edit `.env` with your local MySQL credentials:

   ```dotenv
   DB_HOST=localhost
   DB_PORT=3306
   DB_NAME=spendwise_db
   DB_USERNAME=your_mysql_username
   DB_PASSWORD=your_mysql_password
   ```

   `DB_USERNAME` and `DB_PASSWORD` are required. An empty password is allowed only if your MySQL account truly has no password.

3. Keep `.env` out of Git. It is already excluded by `.gitignore`.

The other local settings in `.env.example` are optional:

- `CORS_ALLOWED_ORIGINS` — browser origins allowed to call the backend.
- `VITE_API_BASE_URL` — frontend API URL; defaults to `http://localhost:8080/api/v1`.
- `SPRING_PROFILES_ACTIVE` — defaults to `dev`, which enables idempotent seed data.

If `frontend/.env` is missing, startup creates it from `VITE_API_BASE_URL`. An existing `frontend/.env` is never overwritten.

---

## 4. Startup

From the repository root, run the only primary startup command:

```bash
npm run dev:all
```

It performs these steps in order:

1. Checks Java, Maven, Node and npm.
2. Checks MySQL connectivity using the configured credentials.
3. Creates the configured database if it does not exist, preserving any existing database and data.
4. Starts the Spring Boot backend. Flyway applies `V1` and `V2` migrations; the `dev` profile then idempotently seeds the local data owner and predefined categories.
5. Waits for the backend API to become ready.
6. Starts the React/Vite frontend and waits for it to become ready.

Logs from both services are shown with `[backend]` and `[frontend]` prefixes.

Ports `8080` and `5173` are checked before startup. If a port is occupied, the command reports the owning process and stops without killing unrelated processes.

To stop both services cleanly, press `Ctrl+C` in the terminal.

---

## 5. URLs

Once startup reports that SpendWise is running:

- Frontend: **http://localhost:5173**
- Backend API: **http://localhost:8080/api/v1**

No login screen is present; all application screens are directly accessible.

---

## 6. Troubleshooting

| Symptom | Action |
|---|---|
| `Missing required configuration: DB_USERNAME` or `DB_PASSWORD` | Copy `.env.example` to `.env` and fill in your local MySQL credentials. |
| `MySQL access denied` | Check `DB_USERNAME` and `DB_PASSWORD` in `.env`; confirm the account can connect from `localhost` over TCP. |
| `Cannot connect to MySQL at localhost:3306` | Start the `MySQL80` service and check `DB_HOST` / `DB_PORT`. |
| `mysql.exe was not found` | Add the MySQL client `bin` directory to `PATH`, or install MySQL Server 8.x. |
| Account cannot create databases | Grant `CREATE` to the configured MySQL user, or create the database once manually. |
| `Port 8080/5173 is already in use` | Stop the reported process or change the relevant port before starting. |
| `Backend did not become ready` | Read the `[backend]` log above. Common causes are wrong database credentials, an unreachable MySQL server, or a Flyway error. |
| `Frontend did not become ready` | Read the `[frontend]` log. Confirm `frontend/node_modules` is installed; startup installs it automatically if missing. |
| Processes remain after an abnormal terminal close | Find the PIDs printed in the startup log and stop them manually. A normal `Ctrl+C` cleans up both process trees. |
