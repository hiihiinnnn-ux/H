BEGIN;
CREATE TABLE socket_grants (
  token_hash text PRIMARY KEY, session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  trip_id uuid NOT NULL REFERENCES trips, expires_at timestamptz NOT NULL
);
CREATE INDEX socket_grants_expiry_idx ON socket_grants (expires_at);
COMMIT;
