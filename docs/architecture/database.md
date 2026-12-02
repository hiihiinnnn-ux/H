# Database design and entity relationships

```mermaid
erDiagram
  ACCOUNTS ||--o{ SESSIONS : uses
  ACCOUNTS ||--o{ PLATFORM_GRANTS : holds
  ACCOUNTS ||--o{ ORGANIZATION_MEMBERS : joins
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : contains
  ORGANIZATIONS ||--o{ DOCUMENTS : submits
  ORGANIZATIONS ||--o{ VERIFICATION_REQUESTS : requests
  ORGANIZATIONS ||--o{ VEHICLES : operates
  VEHICLES ||--o{ SEATS : contains
  ORGANIZATIONS ||--o{ DRIVERS : employs
  GOVERNORATES ||--o{ DISTRICTS : contains
  ORGANIZATIONS ||--o{ STOPS : manages
  ORGANIZATIONS ||--o{ ROUTES : defines
  ROUTES ||--|{ ROUTE_STOPS : orders
  STOPS ||--o{ ROUTE_STOPS : used_at
  RECURRING_SCHEDULES ||--o{ TRIPS : generates
  VEHICLES ||--o{ TRIPS : serves
  ROUTES ||--o{ TRIPS : schedules
  TRANSPORT_GROUPS ||--o{ TRIPS : reserves
  TRIPS ||--o{ BOOKINGS : carries
  BOOKINGS ||--o| TICKETS : issues
  TICKETS ||--o| BOARDING_RECORDS : verifies
  BOOKINGS ||--o| PAYMENTS : charges
  PAYMENTS ||--o{ REFUNDS : may_receive
  PAYMENTS ||--o{ PAYMENT_EVENTS : reconciles
  TRANSPORT_GROUPS ||--o{ GROUP_MEMBERSHIPS : admits
  GROUP_MEMBERSHIPS ||--o{ SUBSCRIPTIONS : renews
  TRIPS ||--o{ ATTENDANCE : records
  TRANSPORT_GROUPS ||--o{ GROUP_MESSAGES : carries
  TRIPS ||--o{ LOCATION_UPDATES : emits
  ACCOUNTS ||--o{ NOTIFICATIONS : receives
  BOOKINGS ||--o{ COMPLAINTS : receives
  TRIPS ||--o{ INCIDENTS : records
  ACCOUNTS ||--o{ AUDIT_LOGS : acts
```

Use `timestamptz` for events and `date` and `time` for Baghdad schedules. Monetary columns use integer IQD. Composite foreign keys link trips, routes, stops, drivers and vehicles to the same organization. PostgreSQL uses a partial GiST exclusion constraint over trip ID, seat label and the half-open segment interval. Adjacent intervals can use the same seat. The ticket and boarding uniqueness constraints prevent duplicate issuance and boarding.

Prisma introspection cannot express every partial index, check or exclusion constraint. The reviewed SQL migrations are the source of truth. Do not substitute `prisma db push`. Run `pnpm db:validate` and `pnpm db:migrate` against a clean database, then run the concurrency tests. Use direct `DATABASE_URL_UNPOOLED` for migrations and pooled `DATABASE_URL` for applications. [Neon connection methods](https://neon.com/docs/connect/connection-pooling)

Use a separate disposable database for CI. Protect production credentials and keep migration credentials distinct from the runtime role. Provision schema-level runtime grants explicitly, including sequence and function access where needed. For production restore, restore into an isolated branch, reconcile reservations and payments, and switch endpoints only after verification.
