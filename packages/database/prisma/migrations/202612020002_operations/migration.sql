BEGIN;
CREATE TABLE organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations,
  account_id uuid NOT NULL REFERENCES accounts, role text NOT NULL CHECK (role IN ('manager','driver')),
  created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz,
  UNIQUE (organization_id, account_id, role)
);
CREATE INDEX organization_invitations_inbox_idx ON organization_invitations (account_id) WHERE accepted_at IS NULL;
CREATE INDEX bookings_active_account_idx ON bookings (account_id, expires_at) WHERE status='held';
CREATE INDEX group_memberships_account_idx ON group_memberships (account_id, status);
CREATE INDEX group_messages_timeline_idx ON group_messages (group_id, created_at DESC);
CREATE INDEX incidents_trip_idx ON incidents (trip_id, created_at DESC);
COMMIT;
