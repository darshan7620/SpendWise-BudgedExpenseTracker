# Phase 4 — Local Data Ownership and CORS

## Summary
Configured the backend for the current local-demo model. A single local data owner is created idempotently for new records, while existing financial records remain visible and editable regardless of their original owner row. CORS is configured directly through Spring MVC for the local frontend origins.

## Key files
- `backend-spendWise/src/main/java/com/spendwise/config/WebConfig.java`
- `backend-spendWise/src/main/java/com/spendwise/service/LocalUserProvider.java`
- `backend-spendWise/src/main/java/com/spendwise/service/impl/LocalUserProviderImpl.java`
- `backend-spendWise/src/main/resources/application.properties`

## Verification
Backend compile and tests passed. No financial records are deleted or rewritten by this phase.
