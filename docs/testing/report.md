# Testing strategy and engineering evidence

## Executed locally on 2 December 2026

| Check | Observed result |
| --- | --- |
| Prisma validation and deployment | Valid schema. All three versioned migrations applied on a fresh PostgreSQL 18.7 database and migration status reported up to date. |
| Lint and type checking | ESLint and the workspace type-check pipeline passed. |
| Unit tests | Six passed. Iraqi phone, timezone and input validation, password verification, RFC TOTP vector and signed gateway IP assertions. |
| PostgreSQL/API integration | Three passed. Actual HTTP, WebSocket and database paths exercised account and session behavior, MFA, operator review, resource isolation, seat holds, payment events, ticket replay, GPS authorization, recurring trip materialization and cleanup. |
| Booking concurrency | Five competing overlapping holds yielded one success and four conflicts. An adjacent segment used the same seat. Four confirmation retries returned the same ticket and created one payment record. Two simultaneous scans produced one boarding. |
| Playwright | Three Chromium tests passed, covering the public reservation-to-QR flow, Arabic RTL at desktop and narrow widths, English LTR, admin/operator sign-in and a cross-origin mutation rejection. |
| Production build smoke | All three Next.js builds, the API, the worker, Prisma generation and Expo Android asset export passed. The built API passed database health and restricted metrics checks. |
| Dependency audit | The registry returned no known advisories after updating esbuild and overriding vulnerable Prisma and Expo transitive dependencies. Expo dependency alignment also passed. |
| k6 discovery smoke | 10 VUs over 20 seconds on a local fixture, 200 successful HTTP responses, zero failures, p95 33.15 ms. This measures one query against local data. National-scale capacity remains unmeasured. |

The local validation host used Node.js 26.13.0, pnpm 10.34.9 and PostgreSQL 18.7. CI targets Node.js 24 LTS and a PostgreSQL 18 service container. The isolated fixture records use the `.invalid` email domain or identifiable test names and exist only in disposable databases.

## Reproduction

Run the workspace checks from the README. Create a separate database with a name ending in `_test`, export `TEST_DATABASE_URL`, migrate it, then run the integration and Playwright suites. Repeat the short k6 smoke using the Playwright trip fixture and an installed k6 binary.

```bash
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm exec tsx tests/load/local-discovery.mts
```

Set `K6_EXECUTABLE` if k6 is outside PATH. The load harness starts the production-mode API on local port 4400, checks health and metrics, and runs only against the disposable database. For other hosts, `tests/load/discovery.js` accepts `DARB_LOAD_URL`, `DARB_LOAD_FROM`, `DARB_LOAD_TO` and `DARB_LOAD_DATE`. Set these to approved isolated data.

## Outstanding acceptance runs

| Area | Required evidence |
| --- | --- |
| Native | Signed APK installation and Maestro execution, including native Arabic/English layout, background GPS, permission denial and revocation, camera, offline tickets and network interruption. The Expo CLI rejected the APK request because it was unauthenticated. |
| AAB | EAS production profile is configured. Signed build and Play distribution need authenticated project access and signing credentials. |
| Providers | Actual email, Iraqi SMS, private storage, push and licensed map availability must be exercised with authorized service accounts. The electronic payment integration test uses an isolated signed fixture contract. |
| Deployment | Provision authorized services, test database restoration and worker operation with managed Redis, then record deployed URLs and revision identifiers. |
| Security | Independent review, multi-instance load, abuse tests, object security scanning, alerting and production incident exercises remain. |

Device tests require a dedicated Android target. The checked-in Maestro flow covers language navigation on the installed app. Additional device cases and provider integration checks are required before production.
