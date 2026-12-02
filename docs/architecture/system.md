# Software architecture and system design

Project H uses a TypeScript modular monolith. The NestJS modules own identity, discovery, booking, ticketing, operator management, groups, tracking and administration. Next.js renders three surfaces. A genuine Expo React Native app shares domain contracts and calls the same API. The BullMQ worker runs in a separate process with the same migration history.

```mermaid
flowchart LR
  P[Passenger web] --> PW[Same-origin gateway]
  O[Operator portal] --> OW[Same-origin gateway]
  A[Admin portal] --> AW[Same-origin gateway]
  M[Expo native] --> API[NestJS API]
  PW --> API
  OW --> API
  AW --> API
  API --> DB[(PostgreSQL)]
  API --> S3[(Private S3-compatible storage)]
  API --> V[Email and SMS verification]
  W[BullMQ worker] --> DB
  W --> Q[(Redis)]
  W --> E[Expo push service]
  M --> WS[Trip-scoped WebSocket]
  P --> WS
  WS --> DB
```

## Transaction flows

Discovery reads published trips from verified operators. The reservation service checks seat and route ownership and expires prior stale holds for the target seat. The exclusion constraint governs overlaps. Confirmation locks the booking and atomically inserts a ticket, a boarding receivable and a notification. A driver confirms payment receipt and boarding in a single transaction. Each ticket has at most one boarding record. A completed trip closes booking states and revokes unused tickets.

The driver starts an assigned trip and explicitly grants the app permission to share location. Ingestion validates session and active assignment, bounds timestamp and accuracy, and deduplicates by trip and sample ID. The server selects the latest recorded point and reassesses freshness. Passenger sockets consume a short-lived grant, recheck the live session and trip scope on every polling cycle, and close on revocation. A disconnected client fetches fresh state and obtains a new grant when it reconnects.

Group membership locks the group row before capacity allocation. Subscription cash recording locks the group and inserts the cash transaction with the subscription. The worker schedules recurring trips 14 days ahead in Baghdad civil time. Duplicate worker runs preserve trip uniqueness through the schedule-and-departure key.

## Decision record

| Decision | Rationale and effect |
| --- | --- |
| ADR-001 Modular monolith | One coordinated transaction boundary for identity, organizations, trips, payments and grants. Services can split after contracts and access rules mature. |
| ADR-002 PostgreSQL as booking authority | Prisma manages versioned migrations and the database connection. Parameterized PostgreSQL queries implement range constraints, locks and booking state transitions. Redis schedules jobs and never allocates seats. |
| ADR-003 Opaque, database-backed identity | An application-owned session avoids separate identity state across four clients. Alternatives evaluated include [Better Auth Expo](https://www.better-auth.com/docs/integrations/expo), managed Neon Auth and external OIDC. Revisit managed identity before regulated launch. Current design must undergo independent review and recovery testing. |
| ADR-004 Native Expo build | Expo Router supplies navigation and deep links. SecureStore stores credentials and offline tickets, and native camera and location APIs handle operational permissions. |
| ADR-005 External services fail closed | Verification and private storage require configured credentials. Electronic payment adapter routes stay disabled pending official merchant access. |
| ADR-006 Scoped GPS delivery | One-use grants and periodic PostgreSQL authorization work across instances without a sticky-session requirement. Load-test the current polling design before selecting hosting capacity or moving to shared event fanout. |
| ADR-007 One auth model, separate web sessions | Each site's same-origin gateway keeps the DB-backed session token in an HttpOnly cookie for its own host. Portals share accounts and role rules. Cross-domain single sign-on is an additional feature. |
