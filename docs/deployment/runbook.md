# Deployment and Android installation

Start with the [production inventory and owner decisions](production-inventory.md).

## Release infrastructure

| Service | Configuration | Dependencies |
| --- | --- | --- |
| Vercel passenger | Hobby for non-commercial use, repository H, root `apps/web` | Allow files outside Root Directory, Next.js, Node 24, `API_INTERNAL_URL` |
| Vercel operator | Same repository, root `apps/operator`, Next.js preset | Same API, separate host and session cookie |
| Vercel administration | Same repository, root `apps/admin`, Next.js preset | Same API, private preview protection and separate login |
| Render API | `render.yaml`, Docker, Free in Frankfurt | Verified hard zero overages, Neon runtime role, MFA key, HTTPS/WSS |
| Worker | Existing local host via Compose profile `worker` | Dedicated runtime DSN, persistent local Redis with `noeviction`, no public ports |
| Neon PostgreSQL | Free, separate migration and academic evaluation projects, Frankfurt, scale-to-zero | Direct migration connection, pooled runtime connections, short restore window |
| Expo | EAS Free, profiles `development`, `apk`, `production` | Project access, free quota, approved HTTPS URL and signing credentials |
| External providers | Disabled until a suitable free account and data authorization exist | Verification credentials, push, private storage, payments and maps |

Use provider-generated hostnames, leave integrations disabled and keep the monthly infrastructure bill at USD $0. Free Render idles and can take about a minute to wake. Wait for the first user-initiated request or retry manually once. Avoid scheduled HTTP traffic. Keep the worker on an existing machine and use the academic database only with an authorized restricted DSN. [Render Free](https://render.com/docs/free) · [Vercel monorepos](https://vercel.com/docs/monorepos)

Keep DARB resources dedicated even when the owner uses the same provider account for other products. Use the three DARB Vercel projects, the DARB Render service, the DARB Neon databases and the DARB worker’s separate Redis instance. Use a dedicated Expo project, Android signing key and, if enabled later, a dedicated push configuration registered under `com.darb.transport`. Generate the API MFA encryption key, gateway key and database credentials independently for DARB. The shared gateway key connects only the three DARB web servers to the DARB API. Keep authentication and session origins scoped to DARB aliases. Use an independently approved DARB domain if custom DNS is authorized later.

## Configuration

| Variable | Runtime | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | API, worker | TLS-enabled PostgreSQL runtime DSN |
| `DATABASE_URL_UNPOOLED` | migration job | Direct PostgreSQL DSN, restricted to approved operators |
| `DATABASE_POOL_MAX` | API, worker | Connection cap. Academic defaults are four for API and two for worker. |
| `REDIS_URL` | worker | Authenticated Redis or Valkey URL |
| `HOST`, `PORT` | API | Container listen interface and platform port |
| `MFA_ENCRYPTION_KEY` | API | Base64-encoded 32-byte stable encryption key |
| `API_INTERNAL_URL` | Next.js servers | HTTPS API base with `/v1/` |
| `APP_ORIGIN` | Next.js servers | Canonical HTTPS origin for each app's mutation and cookie policies. Use separate deployment environment values. |
| `DARB_GATEWAY_KEY` | Next.js servers, API | Shared secret for short-lived, signed client-IP assertions used by API rate limits. Use an independently generated key in each environment. |
| `NEXT_PUBLIC_DARB_MAP_STYLE_URL` | Passenger web build | Optional HTTPS MapLibre style from an approved, licensed map host with attribution and accepted privacy terms. |
| `PUBLIC_WS_URL` | API | `wss://<api-host>/v1/locations/live` |
| `WS_ALLOWED_ORIGINS` | API | Comma-separated exact HTTPS origins with no path or trailing slash. Include the canonical passenger web origin and the API HTTPS origin for native clients that send it. Every live subscription still requires a one-use grant. |
| `TRUST_PROXY_HOPS` | API | Optional trusted proxy count after validating actual ingress behavior |
| `LOCATION_RETENTION_DAYS` | worker | Integer 1–90, default 7, subject to approved retention |
| `METRICS_TOKEN` | API | Optional bearer credential for the OpenTelemetry Collector scrape endpoint. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | API | Private document storage |
| `RESEND_API_KEY`, `EMAIL_FROM` | API | Email verification and account recovery |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | API | Phone verification |
| `EXPO_PUBLIC_API_URL` | Expo config and EAS | Set the approved public HTTPS DARB API ending in `/v1/` in the DARB project's production environment. |
| `EXPO_OWNER`, `EXPO_PROJECT_ID` | Expo config and EAS | Optional assertions for the dedicated owner and project pinned in `apps/mobile/app.config.ts`. |
| `DARB_ANDROID_PACKAGE` | Expo config and EAS | Optional identity assertion. If supplied, it must equal `com.darb.transport`. Both signed profiles pin this value. |
| `GOOGLE_SERVICES_JSON`, `EXPO_PUSH_ACCESS_TOKEN` | EAS file env and worker | FCM app config and Expo push authorization |
| `EXPO_TOKEN` | GitHub Android workflow | Protected EAS authentication secret |
| `DARB_ANDROID_RELEASE` | Passenger web server | Owner-approved JSON with `url`, `applicationId`, `version`, `sha256`, `signingSha256`, and optional `screenshots`. Set `applicationId` to `com.darb.transport` and use the verified HTTPS Expo APK artifact URL. |
| `DARB_PASSENGER_ORIGIN`, `DARB_OPERATOR_ORIGIN`, `DARB_ADMIN_ORIGIN` | Passenger web server | Optional HTTPS origin overrides for the unified homepage. Defaults use the three dedicated academic aliases. |

Use credential stores for secrets and verified EAS production environment settings for cloud bundling. Browser clients receive no provider or database credentials. Configure exports and OAuth integrations only after owner approval.

## Release procedure

1. Verify GitHub checks on the intended revision. Apply migrations to an isolated production-like Neon branch and run the concurrency suite. Record the restore point and rehearse restoration before production.
2. Apply the approved non-destructive migrations using the direct connection. Run `pnpm db:migrate` with the intended database explicitly selected. Apply `infrastructure/neon/runtime-grants.sql` as migration owner, then assign the API and worker NOLOGIN roles to separate restricted login roles. Use the credential manager and a pooled DSN for each service.
3. Deploy only the API to a verified no-overage Render workspace on Free. Confirm its revision before accepting its alias. Start the worker separately from the same revision on an existing local host and verify worker job success, recurring schedules and retention.
4. In Vercel, connect each app to H and set its root, Node version, exact canonical HTTPS `APP_ORIGIN`, gateway key and server-side API URL. Use workspace lockfile discovery and include source outside each root. Verify production aliases against the deployed Git SHA and exercise web and API flows using authorized synthetic records. Browser API calls go through same-origin gateways. The direct Nest API deliberately omits browser CORS grants.
5. Once an authorized free email-verification channel is available, let the designated initial super admin register and verify email, enroll an authenticator, then run `node apps/api/dist/bootstrap-admin.mjs <designated-email>` with authorized maintenance access. A fresh MFA login is required. Keep provisioning and role changes auditable.
6. Verify Android signing and acceptance before distribution. Use provider-generated hostnames and keep integrations disabled until authorized free accounts are available.

Run `node scripts/smoke-hosted.mjs` once after deployment with `DARB_API_ORIGIN`, `DARB_WEB_ORIGIN`, `DARB_OPERATOR_ORIGIN` and `DARB_ADMIN_ORIGIN`. The smoke verifies HTTPS, readiness, OpenAPI, RTL, routing to the shared backend and browser/WebSocket authorization boundaries. Verify revisions separately using each provider’s deploy record. Use a scoped synthetic passenger and authorized driver to exercise a real test grant in an isolated evaluation session.

Service rollback uses the previous application version only when it remains compatible with the migrated schema. Preserve payment, boarding and audit history and follow the disaster recovery procedure when database rollback would be necessary.

## Babil academic pilot

Deploy and verify the Babil access checks in the API before seeding any hosted data. Use an isolated `_test` database for rehearsal, then check the dedicated academic Neon project and database in the provider console. The seed requires a direct maintenance connection and exact target assertions. Inject the following into one protected shell and run `pnpm seed:academic:babil` from the checkout root.

- `DARB_BABIL_DATABASE_URL`, `DARB_BABIL_DATABASE_HOST`, and `DARB_BABIL_DATABASE_NAME` select the dedicated direct PostgreSQL target.
- `DARB_BABIL_OWNER_PASSWORD`, `DARB_BABIL_DRIVER_PASSWORD`, and `DARB_BABIL_PASSENGER_PASSWORD` supply separate synthetic passwords of 24 to 128 characters. Keep them in the owner's credential store. Use the same values for an idempotent rerun. The seed preserves existing passwords and membership decisions.

The synthetic account emails are `owner.babil@academic.darb.invalid`, `driver.babil@academic.darb.invalid`, and `passenger.babil@academic.darb.invalid`. They carry no platform grants, correspond to no real inboxes, and have no recovery delivery. Transfer the passwords privately to the authorized owner. Use an existing MFA-protected administrative account for regulatory review.

The seed links the Hillah and University of Babylon academic stops to verified Babil governorate `IQG07`. The stops have no coordinates or district assignments. The bookable line uses a 24-seat bus at 07:30 Baghdad time, 2,000 IQD, and pay on boarding. The seeded passenger can sign in, select the academic trip from the home screen, book, open the ticket, and accept the invitation to the separate recurring transport group. The owner can view the reservation in the trip table. Driver boarding remains subject to the existing start window, assignment, and ticket verification. Group trips use a 14:30 outbound slot starting the following day to avoid double-scheduling the same vehicle.

The passenger homepage uses IBM Plex Sans Arabic under the SIL Open Font License. The webfonts come from the IBM Plex repository at `ba3013d72a8419a22c758cc51c44e04ac7ea565b`. The license ships with the assets. The coach photograph is generated illustration for the homepage.

## Local worker

After migrating the isolated local database, run `docker compose -f infrastructure/docker/compose.yaml --profile worker up -d --build postgres redis worker`. For the hosted academic DB, inject `DARB_WORKER_DATABASE_URL` from a protected shell and start just `redis worker` with the same command. The worker has no public listener. Stop it between evaluation sessions so periodic DB cleanup does not prevent Neon scale-to-zero. Confirm job completion in logs after restart. Test the optional Upstash TLS endpoint with a dedicated Free database and the exact current BullMQ version before choosing it over local Redis. The free queue budget is 500,000 commands/month including idle operations. Observe consumption during a controlled session and stop the worker before quota pressure. [Upstash BullMQ](https://upstash.com/docs/redis/integrations/bullmq)

The Lenovo LOQ uses the vendor-signed Memurai Developer package in `%LOCALAPPDATA%\DARB Academic`. Run `memurai.exe` with `darb-redis.conf` from that directory so its relative `queue-data` path resolves correctly. The dedicated listener is `127.0.0.1:46379`, with AOF `everysec` and `noeviction`. Start the compiled `apps/worker/dist/main.mjs` with `NODE_ENV=production`, `REDIS_URL=redis://127.0.0.1:46379`, `DATABASE_POOL_MAX=2`, and the worker DSN recovered from `worker-database.dpapi` by the same Windows user. Keep the decrypted DSN in the process environment only. Review `worker.stdout.log` and the BullMQ completed job count after startup. Memurai Developer is licensed for test use and stops after ten days. [Memurai Developer limits](https://www.memurai.com/faq)

## Android

Run these from `apps/mobile` on an authorized machine after authenticating to Expo and verifying the linked project with `npx eas-cli project:info`. Private GitHub repositories on Free can use this command-line path. Use the manual CI workflow only if the existing GitHub account already supports protected environments on private repositories. [DARB Expo project](https://expo.dev/accounts/hhnhhnii-uxs-team/projects/darb) · [GitHub environment eligibility](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

```bash
npx eas-cli build --platform android --profile development
npx eas-cli build --platform android --profile apk
npx eas-cli build --platform android --profile production
```

The APK profile requests a signed standalone Android APK for direct installation. The production profile requests a signed AAB as an optional artifact. Both use the dedicated DARB EAS project and its owner-managed key for `com.darb.transport`. Expo generates the Android Gradle application ID, Kotlin namespace and `darb://` manifest filter from `apps/mobile/app.config.ts`. The generated native directories are ignored by Git. Android treats a build with another package ID as a separate installation.

Before requesting a cloud build, confirm the EAS account is on Free and has quota, and verify the approved HTTPS API. Generating and signing the APK for academic testing requires no Play Developer enrollment. Check the installation rules on the intended devices before distribution. Google's September 2026 rollout applies to participating stores in Brazil, Indonesia, Singapore and Thailand, with wider rollout planned for 2027. For controlled testing on devices subject to verification, Google documents ADB installation or a free limited-distribution account for up to 50 authorized devices. Use the latter only when suitable for the academic cohort. Record package ID and signer SHA-256 before sharing any artifact. [Android verification rollout](https://developer.android.com/developer-verification) · [Limited distribution](https://developer.android.com/developer-verification/guides/limited-distribution)

For internal Android distribution, download the artifact from the authenticated EAS build page, verify its checksum and signing certificate with the distributor, and install on an authorized handset. If prompted, allow installation from the approved source and turn that permission off afterwards. A signed standalone APK starts independently of Expo Go and Metro. Test the installed build with airplane mode, denied camera and location permissions, app reactivation, and sign-out. The AAB is uploaded through Play distribution and is not directly installed as an APK. [EAS APK configuration](https://docs.expo.dev/build-reference/apk/)

For public distribution, run `apksigner verify --print-certs <apk>`, confirm `apkanalyzer manifest application-id <apk>` returns `com.darb.transport`, and compute the file SHA-256. After the owner authorizes sharing, verify from a signed-out session that the direct Expo APK artifact URL returns the exact approved bytes. Record its URL, application ID and digests in the production web project’s `DARB_ANDROID_RELEASE`. The bilingual pages at `/ar/android` and `/en/android` show an unavailable state when the manifest is absent or invalid. Clear the manifest if the artifact is withdrawn or becomes unavailable. [Expo internal distribution and access settings](https://docs.expo.dev/build/internal-distribution/)

Capture homepage previews from the verified APK on an authorized device or emulator. Put the Arabic and English captures under `apps/web/public/android-screenshots` and use the paths `/android-screenshots/<version>-ar.webp` and `/android-screenshots/<version>-en.webp` in `screenshots.ar` and `screenshots.en`. The homepage uses only same-site captures for the approved APK version.

### No-service-fee Android build

On an owner-authorized machine with a supported Android SDK and JDK, use a disposable checkout and export the approved `EXPO_PUBLIC_API_URL` in both the prebuild and Gradle environments. From `apps/mobile`, run `pnpm exec expo prebuild --platform android`, then `./gradlew :app:assembleRelease` from the generated `android` directory (`gradlew.bat` on Windows). Gradle generates an embedded JavaScript release bundle. Treat the generated APK as unapproved until signed and verified with the dedicated DARB release key. Keep the key outside Git, use the Android SDK’s `zipalign` before signing and use an interactive `apksigner sign --ks <owner-keystore> --out <approved-output> <aligned-input>` prompt. Verify the signer fingerprint and use `adb install` on a device. For a local AAB, use `:app:bundleRelease` and the owner-managed Gradle release-signing setup. [Expo local builds](https://docs.expo.dev/guides/local-app-development/) · [Android signing](https://developer.android.com/studio/publish/app-signing) · [APK signing tools](https://developer.android.com/tools/apksigner)
