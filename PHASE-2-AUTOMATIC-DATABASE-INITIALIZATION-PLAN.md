# SpendWise — Automatic Database Initialization Plan

**Status:** design proposal — awaiting review. Nothing in this document has been implemented.
**Project:** `D:\SpendWise`
**Git baseline:** `migration/auth-removed-baseline` @ `168d780`
**Date:** 2026-12-02
**Scope:** database initialisation and startup orchestration for the Spring Boot → FastAPI migration.

---

## 0. Verified starting point

These facts come from the current repository and the read-only checks already performed; they are not assumptions.

| Item | Confirmed value |
|---|---|
| MySQL server | 8.0.46, `localhost:3306`, service `MySQL80` running |
| Server default charset/collation | `utf8mb4` / `utf8mb4_0900_ai_ci` |
| `utf8mb4_unicode_ci` | available (required explicitly; **not** the server default) |
| `lower_case_table_names` | `1` |
| `sql_mode` | `ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION` |
| Server time zone | `SYSTEM` → `India Standard Time` |
| `spendwise_db` | **does not exist**; no SpendWise tables anywhere |
| Local tools | Node `v24.17.0`, npm `11.13.0`, Python `3.12.10`, pip available |
| `backend-py/` | **does not exist** |
| `setup.ps1` | **does not exist** |
| Current orchestrator | `scripts/dev-all.js` (597 lines) already creates the DB via `mysql.exe`, then starts Spring Boot |
| Current schema source | Flyway `V1__create_spendwise_schema.sql`, `V2__remove_authentication.sql` |
| Current seed source | `DevDataSeeder` (16 categories) + `LocalUserProviderImpl` |

The existing `scripts/dev-all.js` already has the right shape: `.env` parsing, secret sanitisation, MySQL checks, port checks, readiness polling, `[backend]`/`[frontend]` prefixed logs, and Windows process-tree cleanup via `taskkill /T /F`. The plan **reuses** that scaffolding instead of replacing it.

---

## 1. Design summary

```
npm run dev:all
   └─ node scripts/dev-all.js
        1. load .env, sanitise secrets
        2. check Node, Python venv, frontend, ports
        3. wait for MySQL TCP readiness
        4. spawn: backend-py\.venv\Scripts\python.exe -m app.init_db
              ├─ connect without a database
              ├─ create spendwise_db only if absent
              ├─ acquire advisory lock
              ├─ classify schema state
              ├─ alembic upgrade head   (or verified adoption)
              ├─ verify live schema == expected manifest
              ├─ seed local owner + 16 predefined categories
              ├─ verify seed counts/identities, row counts unchanged
              └─ exit 0
        5. spawn Uvicorn on 8080, wait for readiness
        6. spawn Vite on 5173, wait for readiness
        7. banner + Ctrl+C cleanup
```

**Ownership rule:** exactly one component owns database logic — the Python initialiser. Node never issues SQL, never creates the database, and never runs migrations. This removes the current duplication where Node creates the DB and Flyway mutates it.

---

## 2. Target file layout

Only the files needed for this feature are listed. The rest of the FastAPI backend is out of scope for this task.

```
D:\SpendWise
├── setup.ps1                                  first-time environment setup (new)
├── package.json                               scripts: dev:all, db:init, dev:java (legacy)
├── scripts\dev-all.js                         modified orchestrator
└── backend-py\
    ├── requirements.txt                       pinned runtime + dev deps
    ├── alembic.ini                            no credentials embedded
    ├── alembic\
    │   ├── env.py                             reads DB_* from environment
    │   └── versions\
    │       └── 0001_initial.py                net post-V2 schema
    └── app\
        ├── config.py                          pydantic-settings
        ├── db\
        │   ├── session.py                     engine/session factory
        │   ├── introspect.py                  live schema → canonical signature
        │   ├── expected.py                    models → canonical signature
        │   ├── verify.py                      diff + actionable error
        │   └── state.py                       state classification matrix
        ├── models\                            users, categories, transactions, budgets, goals
        ├── seed.py                            16 categories + local owner
        └── init_db.py                         CLI entry point
```

`backend-py\.venv\` is local-only and must be added to `.gitignore` (`.venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`). This is a Phase 3 code change, not part of this task.

---

## 3. Fresh database workflow

Triggered when `spendwise_db` does not exist, or exists with zero base tables.

| Step | Action | Failure behaviour |
|---:|---|---|
| 1 | Connect to the **server** (`mysql+pymysql://user:***@host:port/?charset=utf8mb4`), no default schema | exit `11`/`12` with sanitised message |
| 2 | Validate `DB_NAME` against `^[A-Za-z0-9_]+$` and quote it with backticks | exit `10` |
| 3 | `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=%s` | exit `11` |
| 4 | If absent: `CREATE DATABASE \`spendwise_db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci` | exit `13` with grant hint |
| 5 | Reconnect with the schema selected; `SELECT GET_LOCK('spendwise_init:<db>', 30)` | exit `18` on timeout |
| 6 | Confirm zero base tables (ignoring nothing; a brand-new schema is empty) | reclassify if not empty |
| 7 | `alembic upgrade head` → creates `alembic_version` + 5 tables in one revision | exit `15`; see §11 recovery |
| 8 | Introspect live schema and compare to the expected manifest | exit `16` with diff |
| 9 | Seed in one transaction: local owner, then 16 predefined categories | exit `17`; transaction rolls back |
| 10 | Verify: 1 local owner, exactly 16 predefined categories, exact `(name, type)` pairs, 0 duplicates, no auth columns | exit `16` |
| 11 | `RELEASE_LOCK`; print `DB_INIT_OK fresh schema=0001_initial seeded=1/16` | exit `0` |

Notes:

- The database is created with `utf8mb4` / `utf8mb4_unicode_ci` because the server default is `utf8mb4_0900_ai_ci`, which would not match the V1 definition.
- `CREATE DATABASE` is issued only when the schema is absent. It is **never** issued with a drop, and never used to "repair" an existing schema.
- The initial revision creates the **final, authentication-free** schema. The legacy V1 columns `password`, `role`, `active` are never created on a fresh database.
- The V2 data insert (`local@spendwise.local`) is **not** part of the migration. It is seeding, re-run idempotently on every start.

---

## 4. Existing database workflow

`init_db` classifies the live state **before** writing anything. `E` = the five expected tables. `A` = `alembic_version`. `F` = `flyway_schema_history`.

| # | DB | Base tables | `A` | `F` | Auth columns on `users` | Classification | Action |
|---:|---|---|---|---|---|---|---|
| 1 | absent | – | – | – | – | fresh | create, upgrade, seed |
| 2 | present | none | – | – | – | fresh/empty | upgrade, seed |
| 3 | present | `E` | `0001_initial` | any/none | absent | managed, current | verify, seed |
| 4 | present | `E` | known ancestor | any/none | absent | managed, behind | `upgrade head`, verify, seed |
| 5 | present | `E` (+`F`) | absent | V1 **and** V2 success | absent | verified legacy | **file-by-file verify → adopt → verify → seed** |
| 6 | present | `E` (+`F`) | absent | V1/baseline only | **present** | legacy, pre-V2 | **STOP** (exit `14`) |
| 7 | present | subset of `E` | – | – | – | partial/interrupted | **STOP** (exit `14`) |
| 8 | present | `E` + unknown tables | – | – | – | unknown schema | **STOP** (exit `14`) |
| 9 | present | any | unknown/newer revision | – | – | inconsistent | **STOP** (exit `14`) |
| 10 | present | any | `0001_initial` but tables missing | – | – | inconsistent | **STOP** (exit `14`) |
| 11 | present | `E` | absent | V1+V2 success but **schema drift** | absent | drift | **STOP** (exit `16`) with diff |

### Adoption (state 5) — the only automatic stamp

Adoption is allowed **only** when every one of these is true:

1. All five expected tables exist.
2. No base tables other than `E`, `F`, and `A` exist.
3. The live schema signature matches the expected manifest exactly (columns, types, nullability, defaults, PK/auto-increment, unique keys, indexes, foreign keys, engine, charset, collation — see §7 for normalisation rules).
4. `F` contains successful rows for **both** V1 and V2 (`type` `SQL` and/or the `BASE` baseline row at version 1, plus a successful `2` row). No failed rows. No version above 2.
5. `users` has no `password`, `role`, or `active` columns.

If all pass: insert the baseline revision into `alembic_version` via `alembic.command.stamp(cfg, "0001_initial")`. This writes **only** `alembic_version`; it does not alter any application table. The action is logged explicitly:

```
[db] Existing schema verified against revision 0001_initial (5 tables, 16 constraints checked).
[db] Adopting schema: creating alembic_version and recording 0001_initial. No table data changed.
```

If any check fails: exit `14` or `16` with the exact difference. No stamping, no `ALTER`, no "fixing".

`SPENDWISE_AUTO_ADOPT=0` disables adoption and turns state 5 into a stop with a manual command (`python -m app.init_db --adopt-existing`). Default is enabled so `npm run dev:all` stays one command.

### Pre-V2 remediation (state 6)

The tool never drops authentication columns automatically. The error message offers two reviewed options:

1. **Preferred:** start the legacy Java backend once (`npm run dev:java` against that database). Flyway applies V2, then re-run `npm run dev:all`.
2. **Manual DBA step after a backup:**
   ```sql
   ALTER TABLE users
       DROP COLUMN password,
       DROP COLUMN role,
       DROP COLUMN active;
   ```
   followed by re-running `dev:all`, which will adopt the schema.

### Interrupted first migration (state 7)

MySQL DDL is not transactional. If the process dies mid-migration, tables can be left partially created. The tool stops with exit `14`. Because the schema was created by this tool and contains no data, an explicit, guarded recovery command is provided:

```
python -m app.init_db repair-fresh --confirm=spendwise_db
```

It refuses unless: the schema name matches, it has no `alembic_version`, every expected table has **0 rows**, and no unknown base table exists. It is never invoked by `dev:all`.

---

## 5. MySQL permissions required

| Capability | Fresh init | Existing managed DB | Existing adopted (Flyway) DB |
|---|---|---|---|
| `CREATE` on `*.*` or `CREATE` on `spendwise_db.*` | **required** (create schema) | not required | not required |
| `SELECT` on `spendwise_db.*` | required | required | required |
| `INSERT, UPDATE, DELETE` on `spendwise_db.*` | required (seed) | required (seed) | required (seed + `alembic_version`) |
| `CREATE, ALTER, INDEX, REFERENCES` on `spendwise_db.*` | required (migration) | required (future migrations) | required only for `alembic_version` creation |
| `SELECT` on `information_schema` | implicit | implicit | implicit |
| `GET_LOCK` | no privilege needed | no privilege needed | no privilege needed |
| `DROP`, `TRUNCATE`, `FILE`, `PROCESS`, `SUPER`, `RELOAD`, `LOCK TABLES` | **not required** | not required | not required |

Least-privilege recommendation:

```sql
-- runtime application account (normal operation)
GRANT SELECT, INSERT, UPDATE, DELETE ON spendwise_db.* TO 'spendwise_app'@'localhost';

-- migration/init account (setup and upgrades only)
GRANT CREATE, ALTER, INDEX, REFERENCES ON spendwise_db.* TO 'spendwise_migrate'@'localhost';
-- only if this account must also create the schema on first run:
GRANT CREATE ON spendwise_db.* TO 'spendwise_migrate'@'localhost';
```

`GRANT CREATE ON spendwise_db.*` is valid even before the schema exists and is sufficient for `CREATE DATABASE spendwise_db`. The current `.env` uses a full-privilege account; that works, but the plan documents the narrower target. No credential value is written to logs or files.

---

## 6. Alembic migration strategy

### 6.1 One net baseline, not V1+V2 replay

| Option | Verdict |
|---|---|
| Replay V1 then V2 as two Alembic revisions | Rejected: creates auth columns on fresh DBs, then drops them, and embeds a data insert in schema history |
| One revision creating the post-V2 schema | **Chosen** |

`0001_initial` (`down_revision = None`) creates exactly the authentication-free schema: five tables, constraints, indexes, FKs. No seed rows. No `flyway_schema_history`. No `password`/`role`/`active`.

The Java Flyway files remain untouched as the historical source of truth and for provenance.

### 6.2 Schema definition rules

- Exact table/column names, order, lengths, precision, nullability, and defaults from V1 minus the V2-dropped columns.
- `BigInteger` PK + `autoincrement=True`.
- `Numeric(12, 2)` for all money; never `Float`.
- `Date` for `transaction_date`, `target_date`.
- `mysql.DATETIME(fsp=6)` for `created_at` (SQLAlchemy's generic `DateTime` would emit `DATETIME` without fractional seconds).
- `String(10)` for `type`, `String(15)` for `payment_method` / `status`; enum validation lives in Pydantic, not in a MySQL `ENUM`.
- Quoted identifiers for `month` and `year` (`quoted_name(..., True)` or explicit backticks).
- Every table: `mysql_engine='InnoDB'`, `mysql_charset='utf8mb4'`, `mysql_collate='utf8mb4_unicode_ci'`.
- Exact constraint/index names: `uk_user_email`, `idx_user_email`, `uk_category_name_owner_type`, `idx_category_owner`, `fk_category_owner`, `idx_transaction_user_date`, `idx_transaction_category`, `fk_transaction_user`, `fk_transaction_category`, `uk_budget_user_category_month_year`, `idx_budget_user_month_year`, `fk_budget_user`, `fk_budget_category`, `fk_goal_user`.
- Do **not** add indexes that V1 did not declare. MySQL auto-creates indexes for `fk_budget_category` and `fk_goal_user`; the verifier must accept those auto-generated FK indexes (matched by columns, not strict name) while still checking the explicitly named ones.
- `users` intentionally keeps both `uk_user_email` and the redundant `idx_user_email`, to match V1 exactly. Do not "optimise" it during migration.
- No `create_all()`, ever. The app must not call `Base.metadata.create_all()` in any startup path.

### 6.3 Runtime invocation

`init_db` calls Alembic programmatically so state checks, lock, migration, verification, and seeding are one atomic user experience:

```python
cfg = Config("alembic.ini")
cfg.set_main_option("sqlalchemy.url", masked_url)   # real URL only in memory/env
command.upgrade(cfg, "head")
```

`alembic/env.py` reads `DB_*` from the environment and uses `pool.NullPool`. The URL is never written to `alembic.ini` or printed. Logging prints `mysql+pymysql://user:***@host:port/db`.

- `dev:all` never runs `upgrade` against an unclassified schema.
- `alembic_version` must be exactly one row. Unknown, multiple, or newer revisions stop execution.
- `alembic downgrade` is implemented but never called by `dev:all`.
- `alembic check` / autogenerate is used only in development/CI, never at startup (autogenerate output on MySQL can be noisy).

### 6.4 Migration ↔ model consistency test (Phase 3)

A pytest creates a throwaway schema (for example `spendwise_init_test_<pid>`), runs `alembic upgrade head` against it, compares it with `Base.metadata` using the same verifier, and drops the throwaway schema. This guarantees the migration and models cannot silently diverge without touching `spendwise_db`.

---

## 7. Schema verification

`introspect.py` produces a canonical signature; `expected.py` produces the same shape from `Base.metadata`. Comparison rules:

| Area | Compared | Normalisation / exceptions |
|---|---|---|
| Base tables | exact set | allow `alembic_version`; allow `flyway_schema_history` only in adopted DBs |
| Columns | name, ordinal position, data type, nullability, default | normalise `bigint`/`int`, `varchar(n)`, `decimal(12,2)`, `datetime(6)`, `date`; ignore display width |
| Auto-increment | `EXTRA` on PK | value of `AUTO_INCREMENT` counter is ignored (never reset) |
| Primary key | column list | name `PRIMARY` |
| Unique keys | name + column list | exact |
| Indexes | name + column list + uniqueness | auto-created FK indexes accepted by column match; explicitly named indexes must match by name |
| Foreign keys | name, local columns, referenced table/columns, delete/update rule | `RESTRICT` and `NO ACTION` treated as equivalent (MySQL reports both) |
| Engine / charset / collation | per table | `InnoDB`, `utf8mb4`, `utf8mb4_unicode_ci` |

Any difference produces a readable diff, for example:

```
[db] Schema verification failed (exit 16).
[db] transactions: column `notes` expected VARCHAR(255) NULL, found VARCHAR(150) NULL
[db] budgets: index `idx_budget_user_month_year` missing
[db] No changes were made. Fix the schema or restore a backup, then re-run.
```

The verifier is strictly read-only (`information_schema` queries only).

---

## 8. Safe seeding strategy

### 8.1 Local owner

- Email `local@spendwise.local`, full name `Local User`, `created_at = datetime.now()` (naive local time, matching JPA `LocalDateTime.now()`).
- `SELECT` by email first; insert only if absent.
- Catch duplicate-key (`1062`) and re-read, matching `LocalUserProviderImpl`.
- Never update an existing owner row, never change its `user_id`.

### 8.2 Predefined categories

Exactly the 16 entries from `DevDataSeeder`, inserted with `owner_id = NULL`, in this order:

| # | Name | Type | Description |
|---:|---|---|---|
| 1 | Groceries | EXPENSE | Food and household supplies |
| 2 | Rent | EXPENSE | Housing rent |
| 3 | Utilities | EXPENSE | Electricity, water and internet |
| 4 | Transport | EXPENSE | Fuel, tickets and commuting |
| 5 | Dining | EXPENSE | Restaurants and takeaway |
| 6 | Health | EXPENSE | Medical and wellness |
| 7 | Entertainment | EXPENSE | Leisure and subscriptions |
| 8 | Shopping | EXPENSE | General purchases |
| 9 | Education | EXPENSE | Books, courses and fees |
| 10 | Other Expense | EXPENSE | Miscellaneous expenses |
| 11 | Salary | INCOME | Employment income |
| 12 | Freelance | INCOME | Contract work |
| 13 | Business | INCOME | Business income |
| 14 | Investments | INCOME | Investment returns |
| 15 | Gifts | INCOME | Gifts received |
| 16 | Other Income | INCOME | Miscellaneous income |

Identity rule matches the Java seeder: **name + `owner_id IS NULL` + type**. If present, skip; never update the description. The MySQL unique key includes a nullable `owner_id`, so it does not enforce uniqueness for predefined rows; the select-then-insert under the advisory lock is the guard.

### 8.3 Transactions and ordering

- One transaction for the owner insert and one for the category inserts (or a single transaction for all seeding). InnoDB DML is transactional; on any error, roll back.
- `GET_LOCK('spendwise_init:<db>', 30)` serialises concurrent `dev:all` runs. Released in `finally`; also released automatically if the connection drops.
- No `TRUNCATE`, no `DELETE`, no `UPDATE` of existing rows, no auto-increment reset.

### 8.4 Post-seed verification

| Check | Expected |
|---|---|
| `users WHERE email='local@spendwise.local'` | exactly 1 |
| `categories WHERE owner_id IS NULL` | exactly 16 |
| exact `(category_name, type)` pairs | all 16 present, no duplicates |
| auth columns on `users` | 0 |
| `alembic_version` | exactly `0001_initial` |
| row counts `transactions`, `budgets`, `savings_goals` | unchanged by initialisation (captured before seeding) |
| categories with `owner_id IS NOT NULL` | unchanged |

For an existing database, the last two checks are mandatory and logged as before/after counts. Only aggregate counts are printed — no financial rows, notes, or descriptions.

---

## 9. Changes required to `scripts/dev-all.js`

The existing helpers stay: `sanitize`, `step/info/warn/error/fatal`, `parseEnvFile`, `readConfig`, `isPortOccupied`, `startProcess`, `stopProcessTree`, `shutdown`, `waitForHttp`, `ensureFrontendDependencies`.

| Function | Change |
|---|---|
| Constants | replace `BACKEND_DIR` usage with `PY_BACKEND_DIR = path.join(ROOT, 'backend-py')`; add `PYTHON_EXE` (`backend-py\.venv\Scripts\python.exe` on Windows, `bin/python` otherwise); keep `BACKEND_PORT=8080`, `FRONTEND_PORT=5173` |
| `readConfig` | add `appEnv` (`APP_ENV` or fallback `SPRING_PROFILES_ACTIVE` or `dev`), `autoAdopt`, `reload`; keep adding `DB_PASSWORD` to `secrets` |
| `validateConfig` | keep DB checks; drop the Spring-profile requirement; validate `APP_ENV` ∈ {`dev`,`prod`} if used |
| `checkPrerequisites` | remove Java/Maven detection; require `backend-py/`, the venv Python, and `python -c "import fastapi, sqlalchemy, alembic, pymysql, uvicorn"`; keep Node ≥ 20 and frontend checks; fatal with "run .\\setup.ps1" if the venv is missing |
| `findMySqlCli` / `mysqlQuery` / `prepareDatabase` | **removed** from the startup path; Node no longer issues SQL. Replaced by `waitForMySqlPort(config, 30000)` using `net.connect` with 1 s retries |
| `checkPorts` | moved **before** initialisation so a port conflict cannot touch the database |
| new `runDatabaseInit(config)` | spawn the venv Python with `-m app.init_db`, `cwd = backend-py`, stream stdout/stderr as `[db]` through `sanitize`, 180 s timeout, propagate exit code; on failure print the remediation and return false |
| `startProcess` | unchanged, but Uvicorn is spawned as `python -m uvicorn app.main:app --host 127.0.0.1 --port 8080`; on Windows spawn `python.exe` directly (no `cmd.exe` wrapper is needed for an `.exe`) |
| readiness | keep `waitForHttp`; probe `http://127.0.0.1:8080/api/v1/categories?size=1` (already used today, proves API + DB) instead of adding a new endpoint |
| frontend start | unchanged |
| `shutdown` | also terminate an in-flight init child; keep `taskkill /PID <pid> /T /F` on Windows and process-group `SIGTERM` elsewhere |
| banner | replace Spring/profile lines with: frontend URL, API URL, database name/host, schema revision, `APP_ENV` |

Environment for the Python child (never arguments):

```
DB_HOST, DB_PORT, DB_NAME, DB_USERNAME, DB_PASSWORD,
APP_ENV=dev, SEED_DEV=1,
CORS_ALLOWED_ORIGINS,
SPENDWISE_AUTO_ADOPT=1,
PYTHONUNBUFFERED=1, PYTHONIOENCODING=utf-8
```

Logging rules:

- All child output passes through `sanitize()`; `DB_PASSWORD` is registered as a secret before any child starts.
- The startup banner and errors never print the DSN with a password or the environment block.
- MySQL client errors are mapped as today (`1045` auth, `2003` unreachable, `1044` create denied) when Python surfaces them.

---

## 10. How `npm run dev:all` will work

```
============================================================
 SpendWise - one-command development startup
============================================================

[startup] Validating environment
[info]   Node.js 24.17.0, Python 3.12.10 (backend-py\.venv)
[info]   Frontend project found

[startup] Checking application ports
[info]   Port 8080 is free for the backend.
[info]   Port 5173 is free for the frontend.

[startup] Waiting for MySQL at localhost:3306
[info]   MySQL is accepting connections.

[startup] Initialising database 'spendwise_db'
[db]     Connecting to MySQL 8.0.46 at localhost:3306
[db]     Database does not exist; creating (utf8mb4 / utf8mb4_unicode_ci)
[db]     Running Alembic upgrade head -> 0001_initial
[db]     Schema verified: 5 tables, 13 indexes, 6 foreign keys
[db]     Seeding: local owner created, 16 predefined categories created
[db]     Verification passed: 1 owner, 16 categories, 0 auth columns
[db]     DB_INIT_OK

[startup] Starting FastAPI backend
[backend] Uvicorn running on http://127.0.0.1:8080
[info]   Backend is ready: http://localhost:8080/api/v1

[startup] Starting React/Vite frontend
[frontend] VITE ready
[info]   Frontend is ready: http://localhost:5173

============================================================
 SpendWise is running
 Frontend:  http://localhost:5173
 Backend:   http://localhost:8080/api/v1
 Database:  spendwise_db @ localhost:3306 (schema 0001_initial)
 Press Ctrl+C to stop both services cleanly.
============================================================
```

Behavioural guarantees:

- No Uvicorn or Vite process is started until `init_db` exits `0`.
- If a port is occupied, the script stops before touching the database.
- If MySQL is unreachable, the script retries for 30 s, then stops with the service/host/port hint.
- Ctrl+C during init or runtime terminates the whole child tree; no orphan Uvicorn/Vite processes.
- Rerunning on an initialised database is a no-op beyond idempotent seed checks.

---

## 11. Failure and recovery behaviour

| Exit | Meaning | User-visible action | Recovery |
|---:|---|---|---|
| `0` | success | `DB_INIT_OK` | — |
| `10` | invalid configuration | name the key, never the value | fix `.env`, rerun |
| `11` | MySQL unreachable | host/port + service hint | start `MySQL80`, fix `DB_HOST`/`DB_PORT` |
| `12` | authentication failed | "access denied for `<user>`" (no password) | fix credentials |
| `13` | permission denied | exact missing grant | grant, or pre-create the DB |
| `14` | unsupported schema state | state number + explanation | see states 6–9 in §4 |
| `15` | Alembic failure | Alembic error, sanitised | fix cause; re-run; repair only if fresh (§4) |
| `16` | schema verification failed | column/index/FK diff | restore backup or fix intentionally; tool never alters |
| `17` | seeding failed | rolled back, no partial seed | fix cause, rerun (idempotent) |
| `18` | init lock timeout | "another initialisation is running" | wait or stop the other run |
| `19` | repair refused | why it is unsafe | manual DBA action |

Additional recovery rules:

- **Database creation interrupted:** the schema may exist but be empty. Next run classifies it as fresh/empty and proceeds; no drop.
- **Migration interrupted:** partial tables, no `alembic_version` → stop (exit `14`). Use the guarded `repair-fresh` command only when every expected table is empty and no unknown table exists.
- **Seed interrupted:** InnoDB rollback; next run retries; no duplicates.
- **Schema drift after manual edits:** stop with a diff; never auto-ALTER.
- **Unknown/locked account:** stop; do not attempt alternate users or empty-password fallbacks.
- **Ctrl+C during DDL:** treated like an interruption; no automatic destructive cleanup.

### Cross-tool compatibility (important)

After a database has been initialised by the Python tool, **do not start the legacy Spring Boot backend against it**. Flyway would see a non-empty schema without its history, baseline at V1, then try to apply V2, whose `DROP COLUMN password` fails on the authentication-free schema.

- Keep the Java backend as source reference/rollback only.
- For the legacy path, use a separate database (for example `spendwise_java`) and point `.env` at it explicitly.
- On an adopted (originally Flyway-created) database, the Java backend can still run because the schema and `flyway_schema_history` are unchanged by adoption.

---

## 12. `setup.ps1` (first-time setup only)

Not run by `dev:all`; idempotent; no database access.

1. `$ErrorActionPreference = 'Stop'`, print versions.
2. Check: Node ≥ 20, npm, Python ≥ 3.11 (found: 3.12.10), Git, and optionally the MySQL service/`mysql.exe` (warn, do not install).
3. Create `backend-py\.venv` with `python -m venv` if missing.
4. `python -m pip install --upgrade pip`, then `pip install -r backend-py\requirements.txt`.
5. Verify imports: `fastapi`, `uvicorn`, `sqlalchemy`, `alembic`, `pymysql`, `cryptography`.
6. Copy `.env.example` → `.env` **only if `.env` is absent**; print "edit DB_* then run npm run dev:all".
7. Never touch MySQL, never install MySQL/Docker, never overwrite an existing `.env` or venv without an explicit `-Force`.

Pinned dependency set for Phase 3: `fastapi`, `uvicorn[standard]`, `SQLAlchemy>=2`, `PyMySQL`, `cryptography` (required for `caching_sha2_password`), `alembic`, `pydantic>=2`, `pydantic-settings`; dev: `pytest`, `httpx`.

---

## 13. Security

- Credentials are read from `.env`/process env and passed to Python only through the child environment. They are never interpolated into command arguments, SQL logged to disk, or printed.
- `DB_PASSWORD` is registered in the Node `secrets` set before any output, so all child lines are sanitised.
- Python logs a masked DSN only.
- `.env` remains git-ignored; dumps stay outside the repo.
- Least-privilege grants are documented above; the current full-privilege account is acceptable only for local development.
- The tool refuses to guess credentials; a failed login is reported once, not retried with alternatives.
- No stack traces containing the DSN are printed to the console; unexpected exceptions are summarised and the full trace goes to a local log only if `SPENDWISE_DEBUG=1` (still sanitised).

---

## 14. Acceptance criteria for Phase 3

1. **Fresh**: on an empty instance, one `npm run dev:all` creates the schema with `utf8mb4_unicode_ci`, applies `0001_initial`, seeds 1 owner + 16 categories, and starts both servers.
2. **Idempotent**: a second run makes no schema or data changes and reports `created 0 / present 16`.
3. **Existing data preserved**: insert a transaction, a budget, and a goal, rerun init, and confirm row counts and IDs are unchanged.
4. **Adoption**: a scratch Flyway-shaped schema (V1+V2 + history) is verified and stamped without any table change.
5. **Pre-V2**: a scratch schema with auth columns stops with exit `14` and a remediation message; nothing is altered.
6. **Unknown/partial**: a schema with an extra table or missing table stops with exit `14`.
7. **Drift**: a dropped index or wrong column length stops with exit `16` and a precise diff.
8. **Secrets**: run with a sentinel password and assert it never appears in stdout/stderr.
9. **Ctrl+C**: interrupting during init leaves no server processes; the next run gives a deterministic state message.
10. **Concurrency**: two simultaneous init runs are serialised; no duplicate owner/categories.
11. **Readiness ordering**: Uvicorn/Vite never start when init fails.
12. **Ports**: an occupied 8080/5173 stops startup before any DB work.

All tests use throwaway schemas named `spendwise_init_test_*`; the real `spendwise_db` is never created, altered, or dropped by the test suite.

---

## 15. Risks and mitigations

| # | Risk | Mitigation |
|---|---|---|
| 1 | MySQL DDL is non-transactional; interruption leaves partial tables | state detection + guarded `repair-fresh`; never auto-drop |
| 2 | Auto-adoption could mask real drift | strict manifest comparison + Flyway history validation before stamping; opt-out flag |
| 3 | Alembic migration and models drift | pytest that upgrades a scratch schema and compares against `Base.metadata` |
| 4 | MySQL normalises types/defaults differently | canonical normaliser + explicit column types; ignore display width and auto-increment counter |
| 5 | Auto-created FK indexes have engine-chosen names | match FK-backing indexes by columns, not name |
| 6 | `lower_case_table_names=1` | all identifiers lowercase; no quoted mixed-case names |
| 7 | Server timezone IST / naive datetimes | use `datetime.now()`, `DATETIME(6)`, no UTC conversion |
| 8 | `caching_sha2_password` | install `cryptography`, connect over TCP |
| 9 | `utf8mb4_unicode_ci` is not the server default | explicit `CREATE DATABASE` and per-table collation |
| 10 | Windows Ctrl+C does not propagate to children | existing `taskkill /T /F` tree kill; track the init child |
| 11 | Secret leakage via child output | pre-registered `sanitize`, masked DSN, no env dumps |
| 12 | Java backend run against a Python-created schema | documented incompatibility; separate DB or backup rollback |
| 13 | Two `dev:all` instances race | `GET_LOCK` + port checks |
| 14 | `.venv` accidentally committed | `.gitignore` update in Phase 3 |
| 15 | `--reload` spawns extra processes | default off; opt-in via `SPENDWISE_RELOAD=1` |

---

## 16. Decisions requiring your approval

| # | Decision | Recommendation |
|---:|---|---|
| 1 | Automatically adopt a fully verified Flyway schema (write only `alembic_version`) | **Yes**, with `SPENDWISE_AUTO_ADOPT=0` opt-out |
| 2 | Readiness probe: reuse `GET /api/v1/categories?size=1` or add `GET /healthz` | **Reuse** the existing endpoint (no API surface change) |
| 3 | Keep a legacy `npm run dev:java` / `SPENDWISE_BACKEND=java` path during the transition | **Yes**, for rollback and for state-6 remediation |
| 4 | Uvicorn `--reload` in development | **Off by default**, opt-in |
| 5 | Node keeps MySQL CLI checks, or delegates all SQL to Python | **Delegate**; Node only does TCP readiness |
| 6 | Python packaging: `requirements.txt` + venv vs Poetry/uv | **requirements.txt** (simplest, no extra tooling) |
| 7 | Keep fixed ports 8080/5173 | **Yes**, matching the frontend contract |
| 8 | Recovery command for an interrupted fresh init | **Provide** `repair-fresh` with `--confirm=<db>` and strict emptiness checks |

---

## 17. Explicit non-goals

- No FastAPI endpoints, services, or business logic in this task.
- No React/UI changes.
- No Java backend removal or modification.
- No database creation, migration, seeding, or schema change in this task.
- No Alembic files, `backend-py`, or `setup.ps1` created yet.
- No dependency installation.
- No Git commit or history change.

---

## Appendix A — Expected post-V2 schema manifest

All tables: `ENGINE=InnoDB`, `DEFAULT CHARSET=utf8mb4`, `COLLATE=utf8mb4_unicode_ci`.

### `users`
| Column | Type | Null | Extra |
|---|---|---|---|
| `user_id` | `BIGINT` | NO | PK, auto_increment |
| `full_name` | `VARCHAR(100)` | NO | |
| `email` | `VARCHAR(150)` | NO | |
| `created_at` | `DATETIME(6)` | NO | |

Keys: `PRIMARY (user_id)`, `UNIQUE uk_user_email (email)`, `INDEX idx_user_email (email)`.
No foreign keys.

### `categories`
| Column | Type | Null | Extra |
|---|---|---|---|
| `category_id` | `BIGINT` | NO | PK, auto_increment |
| `category_name` | `VARCHAR(100)` | NO | |
| `type` | `VARCHAR(10)` | NO | |
| `description` | `VARCHAR(255)` | YES | |
| `owner_id` | `BIGINT` | YES | |
| `created_at` | `DATETIME(6)` | NO | |

Keys: `PRIMARY`, `UNIQUE uk_category_name_owner_type (category_name, owner_id, type)`, `INDEX idx_category_owner (owner_id)`, `FK fk_category_owner (owner_id) → users(user_id)` RESTRICT/RESTRICT.

### `transactions`
| Column | Type | Null | Extra |
|---|---|---|---|
| `transaction_id` | `BIGINT` | NO | PK, auto_increment |
| `title` | `VARCHAR(150)` | NO | |
| `amount` | `DECIMAL(12,2)` | NO | |
| `type` | `VARCHAR(10)` | NO | |
| `transaction_date` | `DATE` | NO | |
| `notes` | `VARCHAR(255)` | YES | |
| `payment_method` | `VARCHAR(15)` | NO | |
| `user_id` | `BIGINT` | NO | |
| `category_id` | `BIGINT` | YES | |
| `created_at` | `DATETIME(6)` | NO | |

Keys: `PRIMARY`, `INDEX idx_transaction_user_date (user_id, transaction_date)`, `INDEX idx_transaction_category (category_id)`, `FK fk_transaction_user (user_id) → users(user_id)`, `FK fk_transaction_category (category_id) → categories(category_id)`.

### `budgets`
| Column | Type | Null | Extra |
|---|---|---|---|
| `budget_id` | `BIGINT` | NO | PK, auto_increment |
| `limit_amount` | `DECIMAL(12,2)` | NO | |
| `month` | `INT` | NO | quoted identifier |
| `year` | `INT` | NO | quoted identifier |
| `user_id` | `BIGINT` | NO | |
| `category_id` | `BIGINT` | NO | |
| `created_at` | `DATETIME(6)` | NO | |

Keys: `PRIMARY`, `UNIQUE uk_budget_user_category_month_year (user_id, category_id, month, year)`, `INDEX idx_budget_user_month_year (user_id, month, year)`, `FK fk_budget_user (user_id) → users(user_id)`, `FK fk_budget_category (category_id) → categories(category_id)` (engine-created index).

### `savings_goals`
| Column | Type | Null | Extra |
|---|---|---|---|
| `goal_id` | `BIGINT` | NO | PK, auto_increment |
| `goal_name` | `VARCHAR(150)` | NO | |
| `target_amount` | `DECIMAL(12,2)` | NO | |
| `current_amount` | `DECIMAL(12,2)` | NO | no DB default; app supplies 0 |
| `target_date` | `DATE` | NO | |
| `status` | `VARCHAR(15)` | NO | |
| `user_id` | `BIGINT` | NO | |
| `created_at` | `DATETIME(6)` | NO | |

Keys: `PRIMARY`, `FK fk_goal_user (user_id) → users(user_id)` (engine-created index). No other unique key or index.

### Deliberately absent
`users.password`, `users.role`, `users.active`, any `ENUM` columns, any `updated_at`, any soft-delete column, any `CHECK` constraint not present in V1.

---

## Appendix B — Init CLI contract

```
python -m app.init_db                  # create if absent, migrate/adopt, verify, seed
python -m app.init_db --check-only     # classify + verify + report; no writes
python -m app.init_db --adopt-existing # force the adoption path (still strictly verified)
python -m app.init_db --repair-fresh --confirm=<db>  # guarded recovery for interrupted fresh init
```

Flags may also be driven by env (`SPENDWISE_AUTO_ADOPT`, `SPENDWISE_DEBUG`). The default path is what `npm run dev:all` invokes.

---

**Awaiting review.** On approval, Phase 3 will begin with `backend-py` scaffolding, the `0001_initial` revision, and `setup.ps1`; the database will only be created when you explicitly run `npm run dev:all` afterwards.
