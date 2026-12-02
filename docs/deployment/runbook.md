# Deployment and Android installation

## Release infrastructure

| Service | Configuration | Dependencies |
| --- | --- | --- |
| Vercel passenger | Git repository H, root `apps/web`, Next.js preset | Allow files outside Root Directory, Node 24, `API_INTERNAL_URL` |
| Vercel operator | Same repository, root `apps/operator`, Next.js preset | Same API, separate host and session cookie |
| Vercel administration | Same repository, root `apps/admin`, Next.js preset | Same API, private preview protection and separate login |
| Render API | `render.yaml`, Docker, `0.5c-512mb` initial plan | Neon runtime role, MFA key, HTTPS/WSS |
| Render worker | `render.yaml`, Docker, `0.5c-512mb` initial plan | Neon runtime role, Redis-compatible no-eviction instance |
| Neon PostgreSQL | Separate production and test projects or appropriately isolated branches | Operator-approved region, direct migration connection, retained restore history |
| Expo | One EAS project, profiles `development`, `apk`, `production` | Project access, production HTTPS URL, controlled signing credentials, push credentials if enabled |
| Private object storage | Private S3-compatible bucket, scoped app key | Approved region and retention, no public bucket listing or reads |
| Email and SMS | Resend and Twilio Verify | Verified sender, Iraqi mobile delivery and owner authorization |

The Blueprint proposes Frankfurt for both Render services. Confirm the region and paid compute plan before provisioning. Any billed database, storage, EAS, SMS, domain or Vercel service requires owner authorization. Render free web services can suspend when idle. Use load tests and operational targets to choose production capacity. [Render service documentation](https://render.com/docs/your-first-deploy) · [Render Blueprint reference](https://render.com/docs/blueprint-spec) · [Vercel monorepos](https://vercel.com/docs/monorepos)

## Configuration

| Variable | Runtime | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | API, worker | TLS-enabled PostgreSQL runtime DSN |
| `DATABASE_URL_UNPOOLED` | migration job | Direct PostgreSQL DSN, restricted to approved operators |
| `REDIS_URL` | worker | Authenticated Redis or Valkey URL |
| `HOST`, `PORT` | API | Container listen interface and platform port |
| `MFA_ENCRYPTION_KEY` | API | Base64-encoded 32-byte stable encryption key |
| `API_INTERNAL_URL` | Next.js servers | HTTPS API base with `/v1/` |
| `APP_ORIGIN` | Next.js servers | Canonical HTTPS origin for each app's mutation and cookie policies. Use separate deployment environment values. |
| `DARB_GATEWAY_KEY` | Next.js servers, API | Shared secret for short-lived, signed client-IP assertions used by API rate limits. Use an independently generated key in each environment. |
| `NEXT_PUBLIC_DARB_MAP_STYLE_URL` | Passenger web build | Optional HTTPS MapLibre style from an approved, licensed map host with attribution and accepted privacy terms. |
| `PUBLIC_WS_URL` | API | `wss://<api-host>/v1/locations/live` |
| `TRUST_PROXY_HOPS` | API | Optional trusted proxy count after validating actual ingress behavior |
| `LOCATION_RETENTION_DAYS` | worker | Integer 1–90, default 7, subject to approved retention |
| `METRICS_TOKEN` | API | Optional bearer credential for the OpenTelemetry Collector scrape endpoint. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | API | Private document storage |
| `RESEND_API_KEY`, `EMAIL_FROM` | API | Email verification and account recovery |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | API | Phone verification |
| `EXPO_OWNER`, `EXPO_PROJECT_ID`, `DARB_ANDROID_PACKAGE`, `EXPO_PUBLIC_API_URL` | Expo config and EAS | Owner, existing project ID, stable application ID and public API URL |
| `GOOGLE_SERVICES_JSON`, `EXPO_PUSH_ACCESS_TOKEN` | EAS file env and worker | FCM app config and Expo push authorization |
| `EXPO_TOKEN` | GitHub Android workflow | Protected EAS authentication secret |

Use credential stores for secrets and verified EAS production environment settings for cloud bundling. Browser clients receive no provider or database credentials. Configure exports and OAuth integrations only after owner approval.

## Release procedure

1. Verify GitHub checks on the intended revision. Apply migrations to an isolated production-like Neon branch and run the concurrency suite. Record the restore point and rehearse restoration before production.
2. Apply the approved non-destructive migrations using the direct connection. Run `pnpm db:migrate` with the intended database explicitly selected.
3. Create or link Render services, set environment variables, and manually deploy the API and worker from the intended revision. Verify `/v1/health`, `/v1/openapi.json`, worker job success, recurring schedules and retention.
4. In Vercel, connect each app to H and set its root, Node version and server-side API URL. Use workspace lockfile discovery and include source outside each root. Verify production aliases against the deployed Git SHA and exercise the web and API flows using authorized test records.
5. Let the designated initial super admin register and verify email, enroll an authenticator, then run `node apps/api/dist/bootstrap-admin.mjs <designated-email>` with authorized maintenance access. A fresh MFA login is required. Keep provisioning and role changes auditable.
6. Verify Android signing and acceptance before distribution. Assign approved DNS names and activate providers under the owner-authorized accounts.

Service rollback uses the previous application version only when it remains compatible with the migrated schema. Preserve payment, boarding and audit history and follow the disaster recovery procedure when database rollback would be necessary.

## Android

From `apps/mobile` after linking the EAS project:

```bash
npx eas-cli build --platform android --profile development
npx eas-cli build --platform android --profile apk
npx eas-cli build --platform android --profile production
```

The APK profile requests a signed standalone Android APK. The production profile requests an AAB for distribution through Google Play. The build service must have owner-managed Android signing credentials and the secure production environment. The app identifier defaults to `space.elsai.darb`. Confirm it before distributing. An identifier change installs a separate app and cannot upgrade existing installations. iOS uses the same app and needs its own Apple signing and device QA.

For internal Android distribution, download the artifact from the authenticated EAS build page, verify its checksum and signing certificate with the distributor, and install on an authorized handset. If prompted, allow installation from the approved source and turn that permission off afterwards. A signed standalone APK starts independently of Expo Go and Metro. Test the installed build with airplane mode, denied camera and location permissions, app reactivation, and sign-out. The AAB is uploaded through Play distribution and is not directly installed as an APK. [EAS APK configuration](https://docs.expo.dev/build-reference/apk/)
