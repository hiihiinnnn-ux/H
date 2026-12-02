# Software requirements specification

## Product and stakeholders

DARB serves Iraqi passenger bus travel, including private operators, intercity routes, university and employee transport, and recurring private or public groups. Passengers reserve seats and present tickets. Individual owners and company owners operate fleets. Managers configure their own organization's services. Drivers act on their assignments. Support, verification, regulatory, administrative and super-administrative users have separately authorized duties.

## Functional acceptance

| Area | Required behavior | Current implementation |
| --- | --- | --- |
| Identity | Passenger signup, verified contact, recovery, device revocation and privileged MFA | Email and SMS provider adapters, database-backed opaque sessions, encrypted authenticator enrollment, role checks and admin audit. Provider delivery requires activation. |
| Passenger | Discover trips by stops and Baghdad date, compare fares, reserve segment seats, cancel eligible bookings and view history/tickets | Available in web and native with payment on boarding. Electronic checkout and passenger refunds are pending. |
| Operator | Submit evidence, invite staff, register vehicles and drivers, create routes, trips and group schedules | Dedicated portal and tenant-scoped API. Operational policy editing, expenses, operator cancellation and booking-manifest exports need further work. |
| Groups | Invitation and approval, capacity, recurring schedules, attendance, messages and subscriptions | Public, approval and invited membership, bounded joins, cash subscription records, protected group data, absence and moderation. Electronic billing, automated renewals and entitlement enforcement require additional work. |
| Driver | Assigned routes, manifests, QR verification, trip lifecycle and operational reporting | Native driver workspace with parked control, camera, permission-based GPS, attendance and delay/incident reports. On-device acceptance is pending. |
| Tracking | Real samples, trip/session scope, live/stale/offline display and reconnect | GPS ingestion, WebSocket grants and HTTP fallback, native bounded offline queue, and configurable passenger web MapLibre visualization. Map source approval and native device acceptance remain pending. |
| Oversight | Reviewed verification, support, account controls, aggregate regulatory access and audits | Privileged administration and scoped aggregates. Full route and booking oversight, configurable review policy and security alerting remain pending. |
| Deployment | Verified services, signed installable APK and AAB configuration | Repository configuration and CI definitions are present. Production hosting, external credentials and signing remain release gates. |

Arabic is the default language, with English available on each client. Use Arabic RTL and English LTR. All monetary calculations use integer dinars. Display travel dates in Asia/Baghdad. Geography, operator documents, public launch terms, support contacts, protected maps and the final public brand require owner review.

## Operational acceptance

Before launch, run the documented test suite on the intended Git SHA, validate a database restore, verify separate web origins against the shared API, install the signed APK on supported Android devices, and exercise denied and revoked permissions, lost connectivity, app kill, repeated QR scans and account/session revocation. Validate external provider contracts in each provider's isolated environment before enabling production.
