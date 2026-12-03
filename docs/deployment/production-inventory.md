# Zero-cost DARB infrastructure inventory

Checked 3 December 2026. Budget is **USD $0.00/month** for non-commercial academic evaluation using synthetic records.

| Component | Intended free resource | Limits and conditions |
| --- | --- | --- |
| Neon data | `darb-academic`, AWS Frankfurt, PostgreSQL 18, fixed 0.25 CU with scale-to-zero | Verified connected organization `EL` on Free. 100 CU-hours, 1 GB storage and 5 GB transfer per project per month. Compute suspends after 5 minutes idle. Up to 6 hours of restore history subject to change volume. |
| Migration and recovery | Separate `darb-migration-check` project on Neon Free, plus ephemeral PostgreSQL 18 in GitHub Actions | Synthetic fixtures only. Apply migrations through a direct endpoint and use the pooled endpoint for the academic API. Do not copy operational identity or GPS data. |
| API | Render Free in Frankfurt, with a provider-generated HTTPS/WSS hostname | 750 free instance hours per workspace monthly, 5 GB included bandwidth, 500 included build minutes, 15-minute idle spin-down and ephemeral disk. The workspace shows a $0 build-pipeline spend limit. The owner requested keeping the linked payment method. Outbound bandwidth above the included allocation can still incur charges. |
| Worker | Existing Node worker on the Lenovo LOQ | Runs only in the academic environment on the existing machine. Hosting fees are $0, excluding electricity and connectivity. A stopped device pauses maintenance until the worker resumes. |
| Queue | Loopback Memurai Developer for Windows with AOF and `noeviction`; Redis 7 via Compose remains available | Memurai Developer is free for testing and stops after ten days of uptime. The Lenovo queue uses persistent local storage and binds to `127.0.0.1:46379`. [Redis for Windows](https://redis.io/tutorials/howtos/how-to-run-redis-on-windows-natively-with-memurai/) · [Memurai Developer limits](https://www.memurai.com/faq) |
| Web entry points | Vercel Hobby `darb-web`, `darb-operator`, `darb-admin` on provider-generated aliases | Only for qualifying non-commercial academic use. One function region per project. Repository settings select Frankfurt `fra1`. Hobby documents 200 projects, 100 GB fast transfer and one million function invocations included. The connected scope showed Hobby in the dashboard. |
| Build and distribution | Expo EAS Free and GitHub Free | Expo advertises 15 Android builds per month within Free, subject to remaining account quota. Use the owner-controlled project, signer and approved Expo APK artifact URL. The private H repository uses GitHub Actions within the included allowance. |
| External integrations | Disabled by default | Enable only an eligible free account with a hard spending limit and authorization for its data. SMS, electronic payments, private object uploads, push and map credentials remain unset. |

[Neon Free limits](https://neon.com/docs/introduction/plans) · [Render Free limits and overages](https://render.com/docs/free) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) · [Upstash Redis pricing](https://upstash.com/pricing/redis) · [Upstash BullMQ integration](https://upstash.com/docs/redis/integrations/bullmq) · [Expo pricing](https://expo.dev/pricing)

Frankfurt places database data outside Iraq. The Vercel CDN, CI runners and external delivery providers may process data in other locations. The evaluation uses synthetic accounts, identity records, payments, bookings and coordinates. Obtain any required institutional approvals for real data collection, cross-border processing, backup locations and retention before operational use.

## Provisioned resources

| Resource | Observed state |
| --- | --- |
| `darb-migration-check` | Neon Free Frankfurt `fancy-cherry-56317538`. Prisma applied all four migrations. A separate query confirmed 19 governorates and four finished migrations. |
| `darb-academic` | Neon Free Frankfurt `late-resonance-92053445`, database `darb_academic`. All four approved migrations applied, with 19 governorates and separate restricted API and worker roles. The pre-migration recovery branch is `pre-academic-release-20261203`. |
| `darb-web`, `darb-operator`, `darb-admin` | Three Vercel Hobby deployments at revision `ad223aef9ce788fb286be3bf674640410b8522ff` use the same DARB API. [Passenger](https://darb-academic-web.vercel.app) · [Operator](https://darb-academic-operator.vercel.app) · [Admin](https://darb-academic-admin.vercel.app) |
| Expo `@hhnhhnii-uxs-team/darb` | EAS generated the dedicated signing key and built APK `0.1.0` (2) from `ad223aef9ce788fb286be3bf674640410b8522ff`, consuming one free Android build. APK Signature Scheme v2, the package ID, the embedded bundle and `darb://` were verified. A clean Android 30 emulator passed installation, cold launch, Arabic and English navigation and the Tickets deep link. Both release pages serve the approved artifact URL and SHA-256. [Expo build](https://expo.dev/accounts/hhnhhnii-uxs-team/projects/darb/builds/00ed04c2-4897-4560-b25c-675f6cb2bfd1) · [Android download page](https://darb-academic-web.vercel.app/ar/android) |
| Render `DARB Academic` | The isolated Hobby workspace hosts the Free `darb-academic-api` service at `ad223aef9ce788fb286be3bf674640410b8522ff`. HTTPS health and OpenAPI returned 200. The billing dashboard showed $0.00 accrued and projected, with the payment method left attached at the owner's direction. [API health](https://darb-academic-api.onrender.com/v1/health) · [Workspace billing](https://dashboard.render.com/w/tea-dc8i1mnlot8c73artb90/billing) |
| Lenovo LOQ worker and queue | The DARB worker connected to academic Neon over TLS using its restricted account. Three maintenance schedules registered and completed jobs were observed. The persistent Redis-compatible queue is local to the Lenovo. |

Monthly infrastructure charges incurred by these DARB resources are **USD $0.00**.

## Android redesign artifact

On 3 December 2026, the Expo Free APK build `7c3a8293-4dbd-4476-b38c-d2a00878f168` produced DARB `0.2.0` (4) from `b1b1327b70238aca75d223bb0d27314e3ebb0606`. The file SHA-256 is `f33ce5c31aff3315054050f23b56a3fc436d60e09c1a8d04265b1571ed57d7ee`. APK Signature Scheme v2 verified. The signer matched the prior APK at `48d2bbfa39a5340839c6fd418236cb40d5ad4738356e3876bf1e8afac61e18e1`.

The Android 30 emulator updated in place from `0.1.0` (2) and cold-launched without Metro. The installed APK used `com.darb.transport`, `darb://` and min SDK 24. Acceptance verified Arabic and English rendering, the Android date picker, discovering the restricted Babil trip, reserving a seat, confirming a pay-on-boarding ticket, opening a group schedule, and opening a previously saved QR ticket after a cold start in airplane mode and after reconnecting. Responsive web screenshots for the download section were captured from this APK with synthetic academic data. [Expo build](https://expo.dev/accounts/hhnhhnii-uxs-team/projects/darb/builds/7c3a8293-4dbd-4476-b38c-d2a00878f168) · [Android download page](https://darb-academic-web.vercel.app/ar/android)

## Account and release gates

- Keep academic traffic within the included Render bandwidth and instance hours. The payment method permits bandwidth overages after the free allocation is exhausted.
- Preserve the existing DARB Android signer and use the `apk` profile for controlled device testing. Recheck Expo build quota before any additional build. Verify signing, checksum and installation before updating the APK page.
- Reserve optional infrastructure upgrades for a future separately authorized phase. The service interfaces, schema, repository and app remain the same.
