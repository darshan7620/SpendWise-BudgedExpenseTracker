# Phase 2 — Domain Model and Repositories

## Summary
Added the domain types and Spring Data repositories for the financial model: categories, transactions, budgets and savings goals. Monetary fields use `BigDecimal`, dates use `LocalDate`, and creation timestamps use `LocalDateTime`. Validation, unique constraints, foreign keys and indexes preserve data integrity.

## Key files
- `backend-spendWise/src/main/java/com/spendwise/entity/`
- `backend-spendWise/src/main/java/com/spendwise/repository/`

## Verification
Backend compile and context test passed. No API behavior changed in this phase.
