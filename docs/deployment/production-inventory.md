# Zero-cost DARB infrastructure inventory

Checked 3 December 2026. Budget is **USD $0.00/month** for non-commercial academic evaluation using synthetic records.

| Component | Intended free resource | Limits and conditions |
| --- | --- | --- |
| Neon data | `darb-academic`, AWS Frankfurt, PostgreSQL 18, fixed 0.25 CU with scale-to-zero | Verified connected organization `EL` on Free. 100 CU-hours, 1 GB storage and 5 GB transfer per project per month. Compute suspends after 5 minutes idle. Up to 6 hours of restore history subject to change volume. |
| Migration and recovery | Separate `darb-migration-check` project on Neon Free, plus ephemeral PostgreSQL 18 in GitHub Actions | Synthetic fixtures only. Apply migrations through a direct endpoint and use the pooled endpoint for the academic API. Do not copy operational identity or GPS data. |
| API | `darb-api` on Render Free, Frankfurt, free provider-generated HTTPS/WSS hostname | 750 free instance hours per workspace monthly, shared bandwidth and build allowances, 15-minute idle spin-down and ephemeral disk. Free compute alone can still incur bandwidth and build charges on a workspace with a payment method. Use an isolated workspace with no payment method or a verified hard zero-overage policy. The connected workspace contains unrelated services and its zero-overage posture is unverified. |
| Worker | Existing Docker worker on the operator’s available host | No managed dedicated Render worker in the free design. Local single worker uses 0.5 CPU, 512 MiB and persistent loopback/Docker-only Redis. Hosting fees are $0 using an existing device, excluding electricity and connectivity. A stopped device pauses maintenance until the worker resumes. |
| Queue | Local Redis 7 with AOF, `noeviction`; optional Upstash Free in a suitable EU region | Upstash documents BullMQ support over TLS and warns that idle workers issue commands. Free includes one database, 500,000 commands, 250 MB and 10 GB/month. Validate the exact BullMQ scheduler and worker over TLS and measure idle quota before use. Keep Free, without upgrading or adding a payment method. |
| Web entry points | Vercel Hobby `darb-web`, `darb-operator`, `darb-admin` on provider-generated aliases | Only for qualifying non-commercial academic use. One function region per project. Repository settings select Frankfurt `fra1`. Hobby documents 200 projects, 100 GB fast transfer and one million function invocations included. The connected scope showed Hobby in the dashboard. |
| Build and distribution | Expo EAS Free and GitHub Free | Expo advertises 15 Android builds per month within Free, subject to remaining account quota. Use the owner-controlled project, signer and approved Expo APK artifact URL. The private H repository uses GitHub Actions within the included allowance. |
| External integrations | Disabled by default | Enable only an eligible free account with a hard spending limit and authorization for its data. SMS, electronic payments, private object uploads, push and map credentials remain unset. |

[Neon Free limits](https://neon.com/docs/introduction/plans) · [Render Free limits and overages](https://render.com/docs/free) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) · [Upstash Redis pricing](https://upstash.com/pricing/redis) · [Upstash BullMQ integration](https://upstash.com/docs/redis/integrations/bullmq) · [Expo pricing](https://expo.dev/pricing)

Frankfurt places database data outside Iraq. The Vercel CDN, CI runners and external delivery providers may process data in other locations. The evaluation uses synthetic accounts, identity records, payments, bookings and coordinates. Obtain any required institutional approvals for real data collection, cross-border processing, backup locations and retention before operational use.

## Provisioned resources

| Resource | Observed state |
| --- | --- |
| `darb-migration-check` | Neon Free Frankfurt `fancy-cherry-56317538`. Prisma applied all four migrations. A separate query confirmed 19 governorates and four finished migrations. |
| `darb-academic` | Neon Free Frankfurt `late-resonance-92053445`, database `darb_academic`. Verified reachable and empty. Academic migration and runtime credentials are pending release approval. |
| `darb-web`, `darb-operator`, `darb-admin` | Three Vercel Hobby projects created with the corresponding app roots. Git binding, runtime variables and deployment are pending the API endpoint. |
| Expo `@hhnhhnii-uxs-team/darb` | Dedicated project `e8a823d1-f90d-41ad-aaab-5b9d94822e03`. Dashboard verified Free with 0 of 15 Android builds used in the December 2026 billing period. No signed build or DARB signing key is configured. [DARB Expo project](https://expo.dev/accounts/hhnhhnii-uxs-team/projects/darb) |
| API, worker and cloud Redis | No live hosted API, connected worker or cloud Redis recorded. The worker and Redis use the dedicated local option. |

Monthly infrastructure charges incurred by these DARB resources are **USD $0.00**.

## Account and release gates

- Confirm a Render workspace with no overage charges, no paid build pipeline, and sufficient shared free allowance. Do not change the billing or unrelated services in the currently connected workspace.
- Keep the Vercel scope on Hobby and within non-commercial use. Set three exact service origins to their generated aliases and configure the same API endpoint.
- Approve the verified migrations for the dedicated Neon Free academic database and provision restricted runtime roles. Keep the direct migration credential in a protected environment and verify restoration into an isolated target.
- Use the linked DARB Expo Free project and recheck build quota before dispatch. Verify package eligibility for `com.darb.transport`, ownership of the dedicated signing key and the Android test device. Use the protected GitHub environment for CI builds only if the existing plan includes it. Publish a public APK link only after acceptance and artifact approval.
- Reserve optional infrastructure upgrades for a future separately authorized phase. The service interfaces, schema, repository and app remain the same.
