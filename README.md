# Project H · DARB / درب

DARB is an independently operated Iraqi bus transportation platform under development. The same API and PostgreSQL database power passenger web, native Android, operator and administration. The repository is public. Keep private operational details, production records and all credentials outside it.

## Applications

| Workspace | Local entry point | Purpose |
| --- | --- | --- |
| `apps/web` | `http://127.0.0.1:3000/ar` | Search, book, view tickets, join groups |
| `apps/mobile` | Expo development build | Passenger and driver workflows |
| `apps/operator` | `http://127.0.0.1:3001/ar` | Operator onboarding, fleet, schedules, groups and reports |
| `apps/admin` | `http://127.0.0.1:3002/ar` | MFA-protected review, support and regulatory views |
| `apps/api` | `http://127.0.0.1:4000/v1/health` | NestJS modular monolith |
| `apps/worker` | Separate BullMQ process | Hold expiry, recurring trips, GPS retention and push |

`packages/shared` owns contracts, translations, Iraqi formats and brand tokens. `packages/database` owns Prisma and versioned SQL. `packages/ui-web` shares React components and same-origin API gateways across the three Next.js apps.

## Run locally

Use Node.js 24 LTS, pnpm 10.34.9 and Docker Compose or equivalent isolated PostgreSQL 18 and Redis 7 endpoints.

```bash
pnpm install --frozen-lockfile
docker compose -f infrastructure/docker/compose.yaml up -d
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
pnpm db:generate
```

Put the generated MFA encryption key in the untracked `.env`. Export `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in the terminal before running `pnpm db:migrate`. The API and worker read the root `.env` under local development. Next.js defaults to the local API and accepts `API_INTERNAL_URL` in its process environment. Never point test commands at the development or production database.

```bash
pnpm db:migrate
pnpm --filter @darb/api dev
pnpm --filter @darb/worker dev
pnpm --filter @darb/web dev
pnpm --filter @darb/operator dev
pnpm --filter @darb/admin dev
```

Run the services in separate terminals. Visit `/ar` or `/en` on each web app. An empty local database has an empty catalog. The integration and browser tests create isolated fixtures on a database ending in `_test`. Operational accounts require a real verified email or phone. Public trips require verified organizations, vehicles and drivers.

## Verification and release

```bash
pnpm lint
pnpm typecheck
pnpm db:validate
pnpm test
pnpm test:integration
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Set `TEST_DATABASE_URL` to a disposable migrated database for integration and browser tests. `pnpm build` includes the Android JavaScript asset export. The signed Android build runs separately through EAS.

- [Requirements and acceptance](docs/product/requirements.md)
- [Architecture and decisions](docs/architecture/system.md)
- [Data model and migration procedure](docs/architecture/database.md)
- [API specification](docs/api/specification.md)
- [Deployment and Android installation](docs/deployment/runbook.md)
- [Security, privacy and recovery](docs/security/architecture.md)
- [Administration, operator, driver and passenger guides](docs/product/operations.md)
- [Regulatory access and licensing readiness](docs/government/readiness.md)
- [Test strategy and evidence](docs/testing/report.md)
