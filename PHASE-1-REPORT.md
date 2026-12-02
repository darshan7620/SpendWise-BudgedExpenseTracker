# Phase 1 — Project Foundation

## Summary
Established the local project foundation: a Java 21 Spring Boot 4.0.0 backend using Maven and a React + Vite frontend using npm. Added configuration for MySQL, a local API base URL, Git exclusions for build output and local environment files, and minimal application entry points.

## Key files
- `backend-spendWise/pom.xml`
- `backend-spendWise/src/main/java/com/spendwise/SpendWiseApplication.java`
- `backend-spendWise/src/main/resources/application.properties`
- `frontend/package.json`, `frontend/vite.config.js`, `frontend/src/main.jsx`
- `.gitignore`

## Verification
Backend context test and frontend build passed. The project is designed to run locally with MySQL; tests use H2.
