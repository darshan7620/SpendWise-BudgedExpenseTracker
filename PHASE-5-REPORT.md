# Phase 5 — Dashboard and Reporting APIs

## Summary
Added read-only dashboard and reporting endpoints for summaries, monthly trends, category breakdowns, monthly reports and yearly reports. Aggregations use `BigDecimal`, respect month/year boundaries, fill gaps with zero values, and include all records in the requested period.

## Key files
- `backend-spendWise/src/main/java/com/spendwise/controller/DashboardController.java`
- `backend-spendWise/src/main/java/com/spendwise/controller/ReportController.java`
- `backend-spendWise/src/main/java/com/spendwise/service/impl/DashboardServiceImpl.java`
- `backend-spendWise/src/main/java/com/spendwise/service/impl/ReportServiceImpl.java`
- `backend-spendWise/src/main/java/com/spendwise/service/impl/TransactionAnalytics.java`
- `backend-spendWise/src/main/java/com/spendwise/service/impl/ReportPeriod.java`

## Verification
Backend integration tests cover totals, counts, trends, breakdowns, boundaries, empty datasets and invalid parameters.
