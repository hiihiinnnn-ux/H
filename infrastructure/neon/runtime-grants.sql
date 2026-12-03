-- Run as the migration owner after Prisma deploy. Role names are dedicated to DARB.
BEGIN;
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'darb_api_runtime') THEN
    CREATE ROLE darb_api_runtime NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'darb_worker_runtime') THEN
    CREATE ROLE darb_worker_runtime NOLOGIN;
  END IF;
END $roles$;

GRANT USAGE ON SCHEMA public TO darb_api_runtime, darb_worker_runtime;
GRANT SELECT ON accounts, platform_grants, sessions, account_challenges, rate_counters,
  organizations, organization_members, documents, verification_requests, governorates, districts,
  stops, vehicles, seats, drivers, routes, route_stops, transport_groups, recurring_schedules,
  trips, bookings, tickets, boarding_records, payments, refunds, payment_events, group_memberships,
  subscriptions, attendance, group_messages, group_message_reports, location_updates,
  notifications, push_devices, complaints, trip_ratings, incidents, audit_logs, organization_invitations, socket_grants
  TO darb_api_runtime;
GRANT INSERT ON accounts, platform_grants, sessions, account_challenges, rate_counters, organizations,
  organization_members, documents, verification_requests, stops, vehicles, seats, drivers, routes,
  route_stops, transport_groups, recurring_schedules, trips, bookings, tickets, boarding_records,
  payments, payment_events, group_memberships, subscriptions, attendance, group_messages, group_message_reports,
  location_updates, notifications, push_devices, complaints, trip_ratings, incidents, audit_logs, organization_invitations, socket_grants
  TO darb_api_runtime;
GRANT UPDATE ON accounts, sessions, rate_counters, organizations, vehicles, drivers, verification_requests,
  transport_groups, trips, bookings, tickets, payments, group_memberships, attendance, group_messages,
  notifications, push_devices, complaints, trip_ratings, organization_invitations TO darb_api_runtime;
GRANT DELETE ON account_challenges, platform_grants, socket_grants TO darb_api_runtime;
GRANT USAGE ON SEQUENCE audit_logs_id_seq TO darb_api_runtime;

GRANT SELECT ON bookings, location_updates, socket_grants, account_challenges, rate_counters, trips,
  recurring_schedules, organizations, vehicles, drivers, transport_groups, seats,
  notifications, sessions, push_devices, push_deliveries TO darb_worker_runtime;
GRANT SELECT (id, suspended_at) ON accounts TO darb_worker_runtime;
GRANT UPDATE (status) ON bookings TO darb_worker_runtime;
GRANT DELETE ON location_updates, socket_grants, account_challenges, rate_counters, push_devices TO darb_worker_runtime;
GRANT INSERT ON trips, push_deliveries TO darb_worker_runtime;
COMMIT;
