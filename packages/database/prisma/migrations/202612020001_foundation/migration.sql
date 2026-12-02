BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)), phone text UNIQUE CHECK (phone ~ '^\+9647[0-9]{9}$'),
  display_name text NOT NULL, password_hash text NOT NULL,
  email_verified_at timestamptz, phone_verified_at timestamptz, suspended_at timestamptz,
  mfa_secret text, mfa_counter bigint, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform_grants (
  account_id uuid NOT NULL REFERENCES accounts,
  role text NOT NULL CHECK (role IN ('support','verification','regulatory','admin','super_admin')),
  PRIMARY KEY (account_id, role)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
  token_hash text NOT NULL UNIQUE, device_name text NOT NULL, mfa_at timestamptz,
  expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_account_idx ON sessions (account_id, expires_at);
CREATE TABLE account_challenges (
  token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts,
  purpose text NOT NULL CHECK (purpose IN ('verify_email','recover')), expires_at timestamptz NOT NULL
);
CREATE TABLE rate_counters (
  scope text NOT NULL, bucket bigint NOT NULL, hits integer NOT NULL CHECK (hits > 0),
  PRIMARY KEY (scope, bucket)
);

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES accounts,
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('individual','company')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE organization_members (
  organization_id uuid NOT NULL REFERENCES organizations, account_id uuid NOT NULL REFERENCES accounts,
  role text NOT NULL CHECK (role IN ('bus_owner','company_owner','manager','driver')),
  PRIMARY KEY (organization_id, account_id, role)
);
CREATE INDEX organization_members_account_idx ON organization_members (account_id);
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  uploaded_by uuid NOT NULL REFERENCES accounts, object_key text NOT NULL UNIQUE,
  source_name text NOT NULL, content_type text NOT NULL, expires_at date, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  reviewer_id uuid REFERENCES accounts, status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','verified','rejected')), reason text, created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE UNIQUE INDEX verification_requests_open_idx ON verification_requests (organization_id) WHERE status = 'pending';
CREATE TABLE governorates (
  id text PRIMARY KEY, name_ar text NOT NULL, name_en text NOT NULL, source_uri text NOT NULL,
  verified_at timestamptz
);
CREATE TABLE districts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), governorate_id text NOT NULL REFERENCES governorates,
  name_ar text NOT NULL, name_en text NOT NULL, UNIQUE (governorate_id, name_en)
);
CREATE TABLE stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  governorate_id text REFERENCES governorates, district_id uuid REFERENCES districts,
  name_ar text NOT NULL, name_en text NOT NULL,
  kind text NOT NULL DEFAULT 'stop' CHECK (kind IN ('stop','terminal')),
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  CHECK ((latitude IS NULL) = (longitude IS NULL)), UNIQUE (organization_id, id)
);
CREATE TABLE vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  label text NOT NULL, plate text NOT NULL, verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending','verified','rejected')),
  UNIQUE (organization_id, plate), UNIQUE (organization_id, id)
);
CREATE TABLE seats (
  vehicle_id uuid NOT NULL REFERENCES vehicles, label text NOT NULL,
  row_number integer NOT NULL CHECK (row_number > 0), column_number integer NOT NULL CHECK (column_number > 0),
  PRIMARY KEY (vehicle_id, label), UNIQUE (vehicle_id, row_number, column_number)
);
CREATE TABLE drivers (
  organization_id uuid NOT NULL REFERENCES organizations, account_id uuid NOT NULL REFERENCES accounts,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','rejected')),
  PRIMARY KEY (organization_id, account_id)
);
CREATE TABLE routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  name text NOT NULL, UNIQUE (organization_id, id)
);
CREATE TABLE route_stops (
  route_id uuid NOT NULL, organization_id uuid NOT NULL, position integer NOT NULL CHECK (position >= 0),
  stop_id uuid NOT NULL, offset_minutes integer NOT NULL CHECK (offset_minutes >= 0),
  PRIMARY KEY (route_id, position), UNIQUE (route_id, stop_id),
  FOREIGN KEY (organization_id, route_id) REFERENCES routes (organization_id, id),
  FOREIGN KEY (organization_id, stop_id) REFERENCES stops (organization_id, id)
);
CREATE INDEX route_stops_stop_idx ON route_stops (stop_id, route_id);
CREATE TABLE transport_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, route_id uuid NOT NULL,
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('university','employee','private','public')),
  visibility text NOT NULL CHECK (visibility IN ('public','approval','invite')),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000),
  period_days integer NOT NULL CHECK (period_days BETWEEN 1 AND 366),
  fare_iqd integer NOT NULL CHECK (fare_iqd >= 0), UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, route_id) REFERENCES routes (organization_id, id)
);
CREATE TABLE recurring_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL,
  route_id uuid NOT NULL, vehicle_id uuid NOT NULL, driver_id uuid NOT NULL, group_id uuid,
  weekdays smallint[] NOT NULL CHECK (cardinality(weekdays) > 0 AND weekdays <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  departure_local time NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL,
  fare_iqd integer NOT NULL CHECK (fare_iqd >= 0), pay_on_board boolean NOT NULL DEFAULT false,
  CHECK (starts_on <= ends_on), FOREIGN KEY (organization_id, route_id) REFERENCES routes (organization_id, id),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles (organization_id, id),
  FOREIGN KEY (organization_id, driver_id) REFERENCES drivers (organization_id, account_id),
  FOREIGN KEY (organization_id, group_id) REFERENCES transport_groups (organization_id, id)
);
CREATE TABLE trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, route_id uuid NOT NULL,
  vehicle_id uuid NOT NULL, driver_id uuid NOT NULL, group_id uuid,
  recurring_schedule_id uuid REFERENCES recurring_schedules,
  departure_at timestamptz NOT NULL, fare_iqd integer NOT NULL CHECK (fare_iqd >= 0),
  pay_on_board boolean NOT NULL DEFAULT false, cancel_before_minutes integer NOT NULL DEFAULT 60
    CHECK (cancel_before_minutes BETWEEN 0 AND 10080),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','active','completed','cancelled')),
  started_at timestamptz, ended_at timestamptz,
  UNIQUE (id, route_id, vehicle_id), UNIQUE (recurring_schedule_id, departure_at),
  FOREIGN KEY (organization_id, route_id) REFERENCES routes (organization_id, id),
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles (organization_id, id),
  FOREIGN KEY (organization_id, driver_id) REFERENCES drivers (organization_id, account_id),
  FOREIGN KEY (organization_id, group_id) REFERENCES transport_groups (organization_id, id)
);
CREATE INDEX trips_discovery_idx ON trips (departure_at, route_id) WHERE status = 'published' AND group_id IS NULL;
CREATE INDEX trips_org_idx ON trips (organization_id, departure_at);
CREATE INDEX trips_driver_idx ON trips (driver_id, departure_at);
CREATE UNIQUE INDEX trips_active_driver_idx ON trips (driver_id) WHERE status = 'active';
CREATE UNIQUE INDEX trips_active_vehicle_idx ON trips (vehicle_id) WHERE status = 'active';

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
  trip_id uuid NOT NULL, route_id uuid NOT NULL, vehicle_id uuid NOT NULL,
  seat_label text NOT NULL, board_position integer NOT NULL, drop_position integer NOT NULL,
  idempotency_key text NOT NULL, request_hash text NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held','expired','cancelled','payment_pending','confirmed','boarded','completed')),
  fare_iqd integer NOT NULL CHECK (fare_iqd >= 0), expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (board_position < drop_position), UNIQUE (account_id, idempotency_key),
  FOREIGN KEY (trip_id, route_id, vehicle_id) REFERENCES trips (id, route_id, vehicle_id),
  FOREIGN KEY (vehicle_id, seat_label) REFERENCES seats (vehicle_id, label),
  FOREIGN KEY (route_id, board_position) REFERENCES route_stops (route_id, position),
  FOREIGN KEY (route_id, drop_position) REFERENCES route_stops (route_id, position),
  CONSTRAINT bookings_non_overlapping_seats EXCLUDE USING gist
    (trip_id WITH =, seat_label WITH =, int4range(board_position, drop_position, '[)') WITH &&)
    WHERE (status IN ('held','payment_pending','confirmed','boarded'))
);
CREATE INDEX bookings_expiration_idx ON bookings (trip_id, expires_at) WHERE status IN ('held','payment_pending');
CREATE INDEX bookings_account_idx ON bookings (account_id, created_at DESC);
CREATE TABLE tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL UNIQUE REFERENCES bookings,
  issued_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE TABLE boarding_records (
  ticket_id uuid PRIMARY KEY REFERENCES tickets, driver_id uuid NOT NULL REFERENCES accounts,
  boarded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid UNIQUE REFERENCES bookings,
  provider text NOT NULL, provider_reference text, amount_iqd integer NOT NULL CHECK (amount_iqd >= 0),
  status text NOT NULL CHECK (status IN ('pending','confirmed','failed','cancelled','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (provider, provider_reference)
);
CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES payments,
  amount_iqd integer NOT NULL CHECK (amount_iqd > 0), status text NOT NULL
    CHECK (status IN ('requested','pending','confirmed','failed','rejected')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payment_events (
  provider text NOT NULL, event_id text NOT NULL, payment_id uuid NOT NULL REFERENCES payments,
  event_type text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, event_id)
);

CREATE TABLE group_memberships (
  group_id uuid NOT NULL REFERENCES transport_groups, account_id uuid NOT NULL REFERENCES accounts,
  status text NOT NULL CHECK (status IN ('requested','invited','active','removed')),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (group_id, account_id)
);
CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL, account_id uuid NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, fare_iqd integer NOT NULL CHECK (fare_iqd >= 0),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments, CHECK (starts_at < ends_at),
  FOREIGN KEY (group_id, account_id) REFERENCES group_memberships,
  EXCLUDE USING gist (group_id WITH =, account_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
);
CREATE TABLE attendance (
  trip_id uuid NOT NULL REFERENCES trips, account_id uuid NOT NULL REFERENCES accounts,
  status text NOT NULL CHECK (status IN ('absent','boarded')), recorded_by uuid NOT NULL REFERENCES accounts,
  recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (trip_id, account_id)
);
CREATE TABLE group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES transport_groups,
  sender_id uuid NOT NULL REFERENCES accounts, body text NOT NULL, hidden_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE group_message_reports (
  message_id uuid NOT NULL REFERENCES group_messages, reporter_id uuid NOT NULL REFERENCES accounts,
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (message_id, reporter_id)
);
CREATE TABLE location_updates (
  trip_id uuid NOT NULL REFERENCES trips, sample_id uuid NOT NULL, session_id uuid REFERENCES sessions ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision NOT NULL CHECK (accuracy_m BETWEEN 0 AND 10000),
  PRIMARY KEY (trip_id, sample_id)
);
CREATE INDEX location_updates_latest_idx ON location_updates (trip_id, recorded_at DESC, sample_id DESC);
CREATE INDEX location_updates_retention_idx ON location_updates (received_at);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
  kind text NOT NULL, trip_id uuid REFERENCES trips, created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX notifications_account_idx ON notifications (account_id, created_at DESC);
CREATE TABLE push_devices (
  token text PRIMARY KEY, session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE
);
CREATE TABLE push_deliveries (
  notification_id uuid NOT NULL REFERENCES notifications ON DELETE CASCADE, token text NOT NULL REFERENCES push_devices ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (notification_id, token)
);
CREATE TABLE complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts,
  booking_id uuid NOT NULL REFERENCES bookings, body text NOT NULL, status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','resolved')), response text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE trip_ratings (
  booking_id uuid PRIMARY KEY REFERENCES bookings,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), trip_id uuid NOT NULL REFERENCES trips,
  reported_by uuid NOT NULL REFERENCES accounts, kind text NOT NULL CHECK (kind IN ('delay','incident')),
  body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid NOT NULL REFERENCES accounts,
  action text NOT NULL, resource_id uuid, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
