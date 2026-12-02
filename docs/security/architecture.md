# Security, privacy and disaster recovery

The architecture is informed by OWASP web, API and mobile guidance. A release still requires independent assessment and organizational acceptance. [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) · [OWASP API Security](https://owasp.org/www-project-api-security/) · [OWASP MASVS](https://mas.owasp.org/MASVS/)

## Threat model

| Risk | Current controls | Release work |
| --- | --- | --- |
| Account theft, brute force and CSRF | Salted scrypt password derivation, hashed opaque sessions, expiring recovery challenges, database rate counters, HttpOnly browser cookie, same-origin mutation checks | Test proxy IP attribution, recovery abuse and large-scale credential stuffing. Establish credential and MFA recovery procedures. |
| Administrative escalation and tenant leakage | Live role lookup, MFA, scoped operator queries and composite foreign keys, audited reason for privileged record access | Independent tenant/role review and tamper-evident external audit sink. |
| Seat races and ticket replay | SQL exclusion constraints, transaction locks, idempotency key, unique ticket and boarding records | Repeat multi-node and sustained load tests. |
| GPS stalking, stale and fabricated display | Trip- and session-scoped grants, retained timestamps, bounded samples, deny access after trip ends | Evaluate device attestation, physical GPS spoofing, permission revocation, background behavior and telemetry capacity. |
| Document disclosure and malicious uploads | Private bucket, strict byte limits, PNG/JPEG signatures, short signed attachment links and audit records | Add server-side image re-encoding or quarantine scanning and a breached-document response exercise. |
| Payment fraud | Boarding cash confirmation, unique payment and provider mappings, provider verification interface and event amount matching | Merchant-approved implementation, settlement controls and reconciliation exercises. |
| Dependency and secret exposure | Lockfile audit, GitHub secret scan, no production data in fixtures, error redaction | Pin approved actions, send alerts to the security owner and set a patch SLA. |

OWASP review scope includes authorization, injection, SSRF, CSRF, browser content security, session handling, mobile local data, camera, offline tickets and all provider callbacks. Infrastructure must terminate TLS and forward to fixed origins. PostgreSQL locks protect integrity across clients. Production document and payment endpoints require separate vendor and data reviews.

## Data minimization and retention

Collect a display name and contact details for accounts. Store password derivations, session digests and encrypted MFA keys. Passenger manifests contain operational names and seat or attendance data. QR values contain an opaque ticket ID. GPS coordinates are retained only for driver trips and are removed by the worker after the configured window. Native untransmitted location points are bounded to ten samples and cleared on stop or assigned-trip authorization failure. Native cached tickets are encrypted per account and eligible for local removal on sign-out. Offline tickets remain subject to server-side validation.

Define and approve deletion and retention periods for passenger profiles, transactions, uploads, audits, backups and communications before accepting real data. Configure object storage, Neon, logging and application monitoring to enforce approved regions and retention. Do not send raw identity documents, body payloads, precise GPS or credentials to external telemetry. Establish requests for access, correction and deletion with counsel and incident ownership.

## Incident response and recovery

1. Restrict the impacted service and preserve sanitized incident metadata. Identify affected tenant, account and time window. Revoke affected sessions and credentials, and separate risk to other tenants.
2. If recovery requires database restoration, restore the last known point into an isolated branch. Verify constraints, checksums where available, current bookings, issued tickets, legitimate payments and audit continuity.
3. Reconcile events after the restore point before switching traffic. Restore object references and queue schedules, and verify access control and QR replay prevention before reopening.
4. Notify designated internal owners and follow approved external obligations. Record recovery time and data loss against formally agreed RTO/RPO. Run restore drills before launch and after major changes.

Retain independently encrypted backups where lawful. Rotating an MFA key requires a controlled re-encryption or authenticator reenrollment plan. The API exposes optional bearer-protected HTTP request counters and latency metrics without passenger or route identifiers. An example OpenTelemetry Collector configuration is under `infrastructure/monitoring`. Production metrics storage, audit sink, traces and alert delivery remain outstanding.
