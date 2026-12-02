# SpendWise — Phase 2 Database Verification Report

**Report status:** UPDATED after re-verification (read-only).  
**Git baseline:** branch `migration/auth-removed-baseline`, commit `168d7804f3e59f8dfc272ad33692e3331f937de6`  
**Phase scope:** read-only verification. No schema, data, code, dependency, or Git history changes were made. No Flyway/Alembic/Spring/FastAPI was run.

---

## Observation timeline (discrepancy explained)

| Observation | Timestamp (IST) | What was checked | Result |
|---|---|---|---|
| **Previous — Observation A** | 2026-12-02 07:57:48 +05:30 | `SELECT VERSION()`; `mysql -D spendwise_db`; `information_schema.SCHEMATA WHERE SCHEMA_NAME='spendwise_db'`; `SCHEMATA LIKE 'spendwise%'`; `SHOW DATABASES`; `TABLES` for `transactions/budgets/savings_goals` | **`spendwise_db` absent.** `ERROR 1049 (42000): Unknown database 'spendwise_db'`. SpendWise-like schema count = 0. Total schemas = 19. |
| **Latest — Observation B** | 2026-12-02 08:15:57 +05:30 (re-verification) | Same server/credentials via `.env`; `SCHEMATA`; `SHOW TABLES`; `information_schema.TABLES/COLUMNS`; triggers/routines/events; Flyway history; business tables; read-only backup | **`spendwise_db` exists.** Schema present, empty. Total schemas = 20. |

**Confirmed discrepancy:** The database was absent at Observation A and present at Observation B on the same configured MySQL instance (`localhost:3306`, MySQL 8.0.46, host `DESKTOP-HAKMV4I`), using the same `.env` configuration. 

**Cause:** **Unknown from read-only evidence.** This report does not attribute creation to any specific process or user. Possible explanations include external/manual creation between observations; no claim is made. No SpendWise application process was started by this verification, and no DDL/DML was executed by this verification.

**Current confirmed state (Observation B):** `spendwise_db` exists, is **empty and newly created / uninitialized** (no base tables, no Flyway history, no routines/triggers/events, no application rows). It is safe to treat as a fresh schema for initialization planning, but **no initialization was performed**.

---

## 1. Connection Verification

### Configuration (values never printed)

| Key | Status |
|---|---|
| `DB_HOST` | present → `localhost` |
| `DB_PORT` | present → `3306` |
| `DB_NAME` | present → `spendwise_db` (matches) |
| `DB_USERNAME` | present (masked; not recorded — identical to password value, credential hygiene issue) |
| `DB_PASSWORD` | present, non-empty (never printed/logged/written) |
| `CORS_ALLOWED_ORIGINS` | present |
| `SPRING_PROFILES_ACTIVE` | present → `dev` |

- `.env` exists at `D:\SpendWise\.env`, is ignored by `.gitignore:26:.env`, and is not tracked.
- Password passed only through `MYSQL_PWD` process environment for child processes and removed in `finally`. Never in command arguments or report output.

### Service / tooling

| Item | Finding |
|---|---|
| Service | `MySQL80` — Running, StartType Automatic |
| Listener | `:::3306` LISTEN, PID `8376` (`mysqld`) |
| `mysql.exe` | `C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe` v8.0.46 |
| `mysqldump.exe` | `C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe` v8.0.46 |

### Server facts (read-only)

| Setting | Value |
|---|---|
| `@@version` | `8.0.46` |
| `@@version_comment` | `MySQL Community Server - GPL` |
| `@@hostname` | `DESKTOP-HAKMV4I` |
| `@@port` | `3306` |
| `@@datadir` | `C:\ProgramData\MySQL\MySQL Server 8.0\Data\` |
| `@@lower_case_table_names` | `1` |
| `@@sql_mode` | `ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION` |
| `@@time_zone` | `SYSTEM` |
| `@@system_time_zone` | `India Standard Time` |
| `@@character_set_server` | `utf8mb4` |
| `@@collation_server` | `utf8mb4_0900_ai_ci` |

### Authentication / privilege

- `SELECT VERSION()` succeeded. `SELECT USER(), CURRENT_USER()` resolved to a single full-privilege local account (name intentionally not recorded because it equals the password value).
- `SHOW GRANTS FOR CURRENT_USER()` shows full `*.*` privileges with grant option. Absence of schema at Observation A was **not** a permission artifact.

### Database existence (Observation B)

| Query | Result |
|---|---:|
| `SCHEMATA WHERE SCHEMA_NAME='spendwise_db'` | 1 row |
| `DEFAULT_CHARACTER_SET_NAME` | `utf8mb4` |
| `DEFAULT_COLLATION_NAME` | `utf8mb4_unicode_ci` |
| Total schemas on instance | 20 (was 19 at Observation A) |

**Creation metadata:** MySQL `information_schema.SCHEMATA` does not expose schema creation time. Filesystem datadir `C:\ProgramData\MySQL\MySQL Server 8.0\Data\spendwise_db` exists but is ACL-restricted (`Access is denied` from this shell); no filesystem timestamp was read. Creation time is **unavailable** from read-only SQL evidence.

---

## 2. Backup

**Created (read-only dump).**

| Item | Value |
|---|---|
| Backup directory | `D:\SpendWise-backups\` (outside repo) |
| File | `D:\SpendWise-backups\spendwise_db-20261202-081557.sql` |
| Size | 1,633 bytes (non-zero) |
| SHA-256 | `05EB2E228242F17B31581E9D8A1A7440B6F0848A9BF9908BFAA9CDC16ED96305` |
| mysqldump exit | 0 |
| stderr | empty |
| Options | `--single-transaction --routines --triggers --events --databases spendwise_db` |
| Credentials in args/output | none (password via `MYSQL_PWD`, removed after) |
| Overwrite | not applicable; timestamped filename did not exist |

**Verification:**

- Header present: `MySQL dump 10.13  Distrib 8.0.46`, `Host: localhost    Database: spendwise_db`, `Server version 8.0.46`.
- Contains `CREATE DATABASE /*!32312 IF NOT EXISTS*/ \`spendwise_db\` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */`.
- Contains `USE \`spendwise_db\`;`.
- `CREATE TABLE` definitions: **0** (expected for empty schema).
- This backup represents an **empty schema shell**. It is evidence of current state, not a data backup.

---

## 3. Actual Schema Inventory

### Observation B (latest)

| Object | Live state |
|---|---|
| Schema `spendwise_db` | **exists** |
| Default charset/collation | `utf8mb4` / `utf8mb4_unicode_ci` (matches V1/Flyway expectation) |
| Base tables | **0** |
| Views | 0 |
| Triggers | 0 |
| Routines | 0 |
| Events | 0 |
| `SHOW TABLES` | empty result set |
| `information_schema.COLUMNS WHERE TABLE_SCHEMA='spendwise_db'` | 0 rows |

**Expected business tables:**

| Table | Present? |
|---|---|
| `users` | No |
| `categories` | No |
| `transactions` | No |
| `budgets` | No |
| `savings_goals` | No |
| `flyway_schema_history` | No |

No `SHOW CREATE TABLE` output exists because there are no tables.

---

## 4. Flyway Status

**Not present.** `information_schema.TABLES` contains no `flyway_schema_history` for `spendwise_db` (count = 0). No migration versions, success flags, checksums, or timestamps can be reported.

Implication: the schema has not been managed by Flyway. It also has no Alembic `alembic_version` table. It is an empty schema, not a migrated one.

---

## 5. Row Counts and ID Ranges

**Not applicable — no business tables exist.**

| Table | Rows | Min PK | Max PK |
|---|---:|---:|---:|
| `users` | n/a | n/a | n/a |
| `categories` | n/a | n/a | n/a |
| `transactions` | n/a | n/a | n/a |
| `budgets` | n/a | n/a | n/a |
| `savings_goals` | n/a | n/a | n/a |

No financial records, no transaction descriptions, no personal data exposed.

---

## 6. Owner and Predefined-Category Checks

| Check | Result |
|---|---|
| `local@spendwise.local` owner row | **absent** (no `users` table) |
| Any legacy/local owner rows | **none** |
| 16 predefined categories | **absent** (no `categories` table) |
| Any user-created categories | **none** |
| Any SpendWise financial rows | **none** |

---

## 7. V1 / V2 / JPA Comparison

The live schema is an **empty database shell** with correct charset/collation but no tables. The expected design remains the V1+V2/JPA post-auth-removal schema documented in the initialization plan.

| Area | Expected (V1+V2/JPA) | Live (Observation B) | Status |
|---|---|---|---|
| Database exists | yes | yes | OK |
| Charset/collation | `utf8mb4` / `utf8mb4_unicode_ci` | `utf8mb4` / `utf8mb4_unicode_ci` | OK |
| `users` table | present, no auth columns | absent | **missing** |
| `categories` table | present | absent | **missing** |
| `transactions` table | present | absent | **missing** |
| `budgets` table | present | absent | **missing** |
| `savings_goals` table | present | absent | **missing** |
| `flyway_schema_history` | present if Flyway-managed | absent | missing (expected for fresh) |
| `alembic_version` | present if Alembic-managed | absent | missing (expected for fresh) |
| Local owner | 1 row | 0 | missing |
| Predefined categories | 16 rows | 0 | missing |

There is no schema drift because there is no schema to drift; there is only absence of expected objects.

---

## 8. Schema Drift and Risks

| # | Finding | Confirmed? | Impact |
|---|---|---|---|
| 1 | `spendwise_db` now exists but is empty | **Confirmed (Obs B)** | Prior "DB absent" blocker is replaced by "DB empty/uninitialized" |
| 2 | Discrepancy between Obs A (absent) and Obs B (present) | **Confirmed** | Cause unknown from read-only evidence; treat as external state change |
| 3 | Charset/collation are correct | **Confirmed** | Good for future init; do not recreate DB |
| 4 | No tables, no Flyway, no Alembic | **Confirmed** | Fresh initialization path is applicable **if approved** |
| 5 | No data to preserve | **Confirmed** | No row/data loss risk from *this instance*; still do not drop/recreate |
| 6 | `lower_case_table_names=1` | **Confirmed** | Use lowercase identifiers in Alembic/SQLAlchemy |
| 7 | Strict sql_mode / ONLY_FULL_GROUP_BY | **Confirmed** | Test report/trend aggregations |
| 8 | Server default collation is `utf8mb4_0900_ai_ci`, DB is `utf8mb4_unicode_ci` | **Confirmed** | DB already has the required collation; init must not rely on server default |
| 9 | `DB_USERNAME == DB_PASSWORD` (well-known default) | **Confirmed, value not recorded** | Rotate before any broader use; use least-privilege app account |
| 10 | Datadir folder ACL blocks filesystem inspection | **Confirmed** | Creation time unavailable; no impact on SQL verification |

---

## 9. Data-Preservation Recommendations

1. **Do not drop or recreate `spendwise_db`.** It exists with correct charset/collation and is empty.
2. **Do not run Flyway, Alembic, Spring Boot, or FastAPI** until the initialization plan is approved and the chosen path is explicit.
3. The current backup at `D:\SpendWise-backups\spendwise_db-20261202-081557.sql` captures the empty schema shell. Take another timestamped backup before any approved initialization/migration.
4. If real SpendWise data is expected, **stop**: this instance has no data. Locate the correct source before any initialization that could make later restore ambiguous.
5. If this is a greenfield local environment, the approved automatic initialization path (Phase 3, after plan approval) can create tables and seed idempotently. It must never `DROP DATABASE`, `TRUNCATE`, or overwrite existing rows.
6. Keep `.env` and backups out of Git. Do not print credentials.

---

## 10. Is Phase 3 Safe to Begin?

**Conditionally — only after explicit approval, and only on the fresh-empty-schema path.**

| Path | Safe now? | Why |
|---|---|---|
| Implement automatic initialization code (design already drafted) | **Only with explicit approval** | Scope moves into code/Alembic/scripts; no DB changes yet unless run |
| Run initialization against this DB | **Only with explicit approval** | DB is empty and has correct charset/collation; init must be idempotent and verified |
| Treat as data-bearing migration | **No** | There is no existing SpendWise data here to preserve/migrate |
| Start Phase 3 without re-confirming state | **No** | Use this updated report as the baseline; re-check before any write action |

**Recommended next decision for review:**

1. **Approve greenfield initialization** on the existing empty `spendwise_db` (correct charset/collation already set). After approval: implement reviewed init plan, then run init, then verify tables/counts/backup.
2. **Hold** if you expect existing SpendWise data elsewhere — locate/restore it first, then re-verify.
3. **Investigate externally** how/why the schema appeared between 07:57 and 08:15 IST before allowing any write path.

---

## Appendix A — Read-only operations performed (Observation B)

- `SELECT VERSION(), USER(), CURRENT_USER(), @@hostname, @@port;`
- `SELECT SCHEMA_NAME, DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='spendwise_db';`
- `SHOW TABLES;` (in `spendwise_db`)
- `SELECT ... FROM information_schema.TABLES WHERE TABLE_SCHEMA='spendwise_db';`
- `SELECT ... FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='spendwise_db';`
- `SELECT ... FROM information_schema.TRIGGERS/ROUTINES/EVENTS WHERE ..._SCHEMA='spendwise_db';`
- `SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='spendwise_db' AND TABLE_NAME='flyway_schema_history';`
- `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='spendwise_db' AND TABLE_NAME IN ('users','categories','transactions','budgets','savings_goals');`
- `SELECT COUNT(*) FROM information_schema.SCHEMATA;`
- `mysqldump --single-transaction --routines --triggers --events --databases spendwise_db` to `D:\SpendWise-backups\spendwise_db-20261202-081557.sql` (read-only export)

**Not performed:** any `CREATE/ALTER/DROP/TRUNCATE/INSERT/UPDATE/DELETE`, Flyway, Alembic, app startup, dependency install, code edit beyond this report, Git commit/history change/push.

## Appendix B — Backup artifact

- `D:\SpendWise-backups\spendwise_db-20261202-081557.sql`
- Size: 1,633 bytes
- SHA-256: `05EB2E228242F17B31581E9D8A1A7440B6F0848A9BF9908BFAA9CDC16ED96305`
- Contains: DB create/use for `spendwise_db` (`utf8mb4_unicode_ci`), no table definitions, no data.