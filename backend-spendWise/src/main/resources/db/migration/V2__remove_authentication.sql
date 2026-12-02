-- SpendWise is now a local development/demo application without login.
--
-- This migration is additive/safe with respect to financial data:
--   * it does not delete, truncate or rewrite transactions, categories,
--     budgets, savings goals, or pre-existing user rows;
--   * it creates one local data-owner row if absent so new records have a
--     valid foreign key;
--   * it removes only the authentication-only columns (password, role,
--     active) after all code references to them were removed.
--
-- Existing records owned by older user rows are deliberately left untouched;
-- the unauthenticated services read all records so no data is hidden.

INSERT IGNORE INTO users (full_name, email, password, role, active, created_at)
VALUES ('Local User', 'local@spendwise.local', '', 'USER', 1, CURRENT_TIMESTAMP(6));

ALTER TABLE users
    DROP COLUMN password,
    DROP COLUMN role,
    DROP COLUMN active;
