import type { Database } from '@darb/database';

export async function cleanup(db: Database, retentionDays: number) {
  await db.transaction(async tx => {
    await tx.query(`UPDATE bookings SET status='expired' WHERE id IN (SELECT id FROM bookings
      WHERE status='held' AND expires_at<=now() ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED)`);
    await tx.query(`DELETE FROM location_updates WHERE (trip_id,sample_id) IN (SELECT trip_id,sample_id FROM location_updates
      WHERE received_at < now()-$1*interval '1 day' ORDER BY received_at LIMIT 10000)`, [retentionDays]);
    await tx.query('DELETE FROM socket_grants WHERE expires_at<=now()');
    await tx.query('DELETE FROM account_challenges WHERE expires_at<=now()');
    await tx.query("DELETE FROM rate_counters WHERE bucket<extract(epoch FROM now()-interval '2 days')");
  });
}

export async function materializeTrips(db: Database) {
  await db.pool.query(`INSERT INTO trips (organization_id,route_id,vehicle_id,driver_id,group_id,recurring_schedule_id,departure_at,fare_iqd,pay_on_board,status)
    SELECT s.organization_id,s.route_id,s.vehicle_id,s.driver_id,s.group_id,s.id,x.departure,s.fare_iqd,s.pay_on_board,
      CASE WHEN o.status='verified' AND v.verification_status='verified' AND d.verification_status='verified'
        AND (s.pay_on_board OR g.id IS NOT NULL) THEN 'published' ELSE 'draft' END
    FROM recurring_schedules s JOIN organizations o ON o.id=s.organization_id JOIN vehicles v ON v.id=s.vehicle_id
    JOIN drivers d ON (d.organization_id,d.account_id)=(s.organization_id,s.driver_id)
    JOIN accounts assigned ON assigned.id=d.account_id
    LEFT JOIN transport_groups g ON g.id=s.group_id
    CROSS JOIN LATERAL generate_series(GREATEST(s.starts_on,(now() AT TIME ZONE 'Asia/Baghdad')::date)::timestamp,
      LEAST(s.ends_on,(now() AT TIME ZONE 'Asia/Baghdad')::date+14)::timestamp,interval '1 day') AS dates(day)
    CROSS JOIN LATERAL (SELECT (dates.day::date+s.departure_local) AT TIME ZONE 'Asia/Baghdad' AS departure) x
    WHERE extract(dow FROM dates.day)::smallint=ANY(s.weekdays) AND x.departure>now()
      AND assigned.suspended_at IS NULL AND o.status<>'suspended'
      AND (g.id IS NULL OR g.capacity <= (SELECT count(*) FROM seats WHERE vehicle_id=s.vehicle_id))
    ON CONFLICT (recurring_schedule_id,departure_at) DO NOTHING`);
}
