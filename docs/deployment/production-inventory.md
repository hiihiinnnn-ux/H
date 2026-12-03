# Zero-cost DARB infrastructure inventory

Checked 3 December 2026. Budget is **USD $0.00/month** for non-commercial academic evaluation using synthetic records.

| Component | Intended free resource | Limits and conditions |
| --- | --- | --- |
| Neon data | `darb-academic`, AWS Frankfurt, PostgreSQL 18, fixed 0.25 CU with scale-to-zero | Verified connected organization `EL` on Free. 100 CU-hours, 1 GB storage and 5 GB transfer per project per month. Compute suspends after 5 minutes idle. Up to 6 hours of restore history subject to change volume. |
| Migration and recovery | Separate `darb-migration-check` project on Neon Free, plus ephemeral PostgreSQL 18 in GitHub Actions | Synthetic fixtures only. Apply migrations through a direct endpoint and use the pooled endpoint for the academic API. Do not copy operational identity or GPS data. |
| API | Render Free in Frankfurt, with a provider-generated HTTPS/WSS hostname | 750 free instance hours per workspace monthly, shared bandwidth and build allowances, 15-minute idle spin-down and ephemeral disk. With a payment method on file, outbound bandwidth can incur overage charges. The dedicated Hobby workspace has no payment method. Render required a card to provision the Free service. |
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
| `darb-web`, `darb-operator`, `darb-admin` | Vercel Hobby projects with `darb-academic-web.vercel.app`, `darb-academic-operator.vercel.app`, and `darb-academic-admin.vercel.app` assigned, plus the corresponding production origin and gateway settings. The Git deployment and server-side API URL are pending the hosted API. |
| Expo `@hhnhhnii-uxs-team/darb` | Dedicated project `e8a823d1-f90d-41ad-aaab-5b9d94822e03`. EAS generated the first Android signing key for `com.darb.transport`. The Free dashboard showed 0 of 15 Android builds used in December when checked. APK build and publication remain pending the approved HTTPS API. [DARB Expo project](https://expo.dev/accounts/hhnhhnii-uxs-team/projects/darb) |
| Render `DARB Academic` | The isolated workspace `tea-dc8i1mnlot8c73artb90` is Hobby with no card. The API returned HTTP 402 and the dashboard required a card with a temporary $1 authorization, even with Free selected. [Workspace billing](https://dashboard.render.com/w/tea-dc8i1mnlot8c73artb90/billing) |
| Lenovo LOQ worker and queue | The DARB worker connected to academic Neon over TLS using its restricted account. Three maintenance schedules registered and completed jobs were observed. The persistent Redis-compatible queue is local to the Lenovo. |

Monthly infrastructure charges incurred by these DARB resources are **USD $0.00**.

## Account and release gates

- Obtain a card-free Render deployment path or separate authorization for another hard-$0 host. The existing unrelated Render workspace carries a payment method and possible usage overages.
- Set the same verified HTTPS API endpoint for the three Vercel Hobby projects and the Expo production environment.
- Recheck Expo build quota before dispatch. Use the existing DARB key and `apk` profile. Check installation requirements for the intended device and region and publish a link only after artifact verification and acceptance.
- Reserve optional infrastructure upgrades for a future separately authorized phase. The service interfaces, schema, repository and app remain the same.
