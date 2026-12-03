import { Inject, Injectable } from '@nestjs/common';
import { Database, one, type Sql } from '@darb/database';
import { type Actor, type BabilPilot, type Booking, type Ticket, holdSeat, searchTrips, segment, uuid } from '@darb/shared';
import { z } from 'zod';
import { databaseCode, fail, limit, parse, required, sha256 } from './common';
import { collectBoardingFare, recordBoardingReceivable } from './payments';
import { babil } from './babil';

const bookingDetails = `SELECT b.id,b.trip_id,b.status,b.seat_label,b.fare_iqd,b.expires_at,
  t.departure_at + rs1.offset_minutes * interval '1 minute' AS departure_at, o.name AS operator,
  s1.name_ar AS board_ar,s1.name_en AS board_en,s2.name_ar AS drop_ar,s2.name_en AS drop_en,
  k.id AS ticket_id,a.display_name AS passenger
  FROM bookings b JOIN trips t ON t.id=b.trip_id JOIN organizations o ON o.id=t.organization_id
  JOIN accounts a ON a.id=b.account_id
  JOIN route_stops rs1 ON (rs1.route_id,rs1.position)=(b.route_id,b.board_position)
  JOIN route_stops rs2 ON (rs2.route_id,rs2.position)=(b.route_id,b.drop_position)
  JOIN stops s1 ON s1.id=rs1.stop_id JOIN stops s2 ON s2.id=rs2.stop_id
  LEFT JOIN tickets k ON k.booking_id=b.id AND k.revoked_at IS NULL`;
const vacant = `NOT EXISTS (SELECT 1 FROM bookings b
  WHERE b.trip_id=t.id AND b.seat_label=seat.label AND b.board_position<r2.position AND b.drop_position>r1.position
  AND (b.status IN ('confirmed','boarded') OR (b.status IN ('held','payment_pending') AND b.expires_at>now())))`;
const eligible = `t.status='published' AND t.group_id IS NULL AND o.status='verified'
  AND t.departure_at>now() AND t.pay_on_board
  AND EXISTS (SELECT 1 FROM vehicles ev WHERE ev.id=t.vehicle_id AND ev.verification_status='verified')
  AND EXISTS (SELECT 1 FROM drivers ed JOIN accounts ea ON ea.id=ed.account_id
    WHERE (ed.organization_id,ed.account_id)=(t.organization_id,t.driver_id)
    AND ed.verification_status='verified' AND ea.suspended_at IS NULL)`;
// IDs come from the fixed synthetic scenario. Ordinary route eligibility is unchanged.
const academicAccess = (parameter: number) =>
  `AND (t.organization_id <> '${babil.organization}'::uuid OR $${parameter}::uuid IS NOT DISTINCT FROM '${babil.passenger}'::uuid)`;

type HoldTrip = { id: string; route_id: string; vehicle_id: string; fare_iqd: number; board: number; drop: number };
type BookingLock = { id: string; trip_id: string; status: string; amount: number; valid: boolean };

@Injectable()
export class TransportBooking {
  constructor(@Inject(Database) private readonly db: Database) {}

  async stops(actor?: Actor | null) {
    return (await this.db.pool.query(`SELECT DISTINCT s.id,s.name_ar,s.name_en,g.name_ar AS governorate_ar,g.name_en AS governorate_en FROM stops s
      JOIN route_stops r ON r.stop_id=s.id JOIN trips t ON t.route_id=r.route_id
      LEFT JOIN governorates g ON g.id=s.governorate_id AND g.verified_at IS NOT NULL
      JOIN organizations o ON o.id=t.organization_id WHERE ${eligible} ${academicAccess(1)} ORDER BY s.name_ar,s.id LIMIT 1000`,
    [actor?.id ?? null])).rows;
  }

  async pilot(actor?: Actor | null): Promise<BabilPilot | null> {
    if (actor?.id !== babil.passenger) return null;
    return await one<BabilPilot>(this.db.pool, `SELECT t.id, to_char(t.departure_at AT TIME ZONE 'Asia/Baghdad','YYYY-MM-DD') AS day,
      t.departure_at, t.fare_iqd, json_build_object('id',s1.id,'name_ar',s1.name_ar,'name_en',s1.name_en) AS origin,
      json_build_object('id',s2.id,'name_ar',s2.name_ar,'name_en',s2.name_en) AS destination
      FROM trips t JOIN organizations o ON o.id=t.organization_id
      JOIN route_stops r1 ON r1.route_id=t.route_id AND r1.position=0
      JOIN route_stops r2 ON r2.route_id=t.route_id AND r2.position=1
      JOIN stops s1 ON s1.id=r1.stop_id JOIN stops s2 ON s2.id=r2.stop_id
      WHERE ${eligible} AND t.organization_id=$1 AND t.recurring_schedule_id=$2 ORDER BY t.departure_at LIMIT 1`,
    [babil.organization, babil.bookingSchedule]) ?? null;
  }

  async discover(input: unknown, actor?: Actor | null) {
    const q = parse(searchTrips, input);
    if (q.from === q.to) fail(400, 'identical_stops');
    return (await this.db.pool.query(`SELECT t.id,o.name AS operator,v.label AS vehicle,r.name AS route,
      t.departure_at + r1.offset_minutes * interval '1 minute' AS departure_at,
      t.departure_at + r2.offset_minutes * interval '1 minute' AS arrival_at,
      t.fare_iqd,t.pay_on_board,(SELECT count(*)::integer FROM seats seat WHERE seat.vehicle_id=t.vehicle_id AND ${vacant}) AS available
      FROM trips t JOIN organizations o ON o.id=t.organization_id JOIN vehicles v ON v.id=t.vehicle_id
      JOIN routes r ON r.id=t.route_id JOIN route_stops r1 ON r1.route_id=t.route_id AND r1.stop_id=$1
      JOIN route_stops r2 ON r2.route_id=t.route_id AND r2.stop_id=$2
      WHERE ${eligible} ${academicAccess(5)} AND r1.position<r2.position AND t.departure_at>=($3::date::timestamp AT TIME ZONE 'Asia/Baghdad')-interval '2 days'
      AND (t.departure_at + r1.offset_minutes * interval '1 minute') AT TIME ZONE 'Asia/Baghdad' >= $3::date
      AND (t.departure_at + r1.offset_minutes * interval '1 minute') AT TIME ZONE 'Asia/Baghdad' < $3::date+1
      ORDER BY CASE WHEN $4='fare' THEN t.fare_iqd END, departure_at,t.id LIMIT 100`,
    [q.from, q.to, q.date, q.sort, actor?.id ?? null])).rows;
  }

  async seats(id: string, input: unknown, actor?: Actor | null) {
    const q = parse(segment, input);
    const result = await this.db.pool.query(`SELECT seat.label,seat.row_number,seat.column_number,${vacant} AS available
      FROM trips t JOIN organizations o ON o.id=t.organization_id JOIN seats seat ON seat.vehicle_id=t.vehicle_id
      JOIN route_stops r1 ON r1.route_id=t.route_id AND r1.stop_id=$2
      JOIN route_stops r2 ON r2.route_id=t.route_id AND r2.stop_id=$3
      WHERE t.id=$1 AND ${eligible} ${academicAccess(4)} AND r1.position<r2.position ORDER BY seat.row_number,seat.column_number`,
    [id, q.from, q.to, actor?.id ?? null]);
    if (!result.rowCount) fail(404, 'trip_unavailable');
    return result.rows;
  }

  async list(actor: Actor) {
    return (await this.db.pool.query<Booking>(`${bookingDetails} WHERE b.account_id=$1 ORDER BY b.created_at DESC LIMIT 150`, [actor.id]))
      .rows.map(booking => booking.status === 'held' && new Date(booking.expires_at).getTime() <= Date.now()
        ? { ...booking, status: 'expired' as const } : booking);
  }

  private async read(db: Sql, actor: Actor, id: string) {
    return required(await one<Booking & { passenger: string }>(db, `${bookingDetails} WHERE b.id=$1 AND b.account_id=$2`, [id, actor.id]));
  }

  async hold(actor: Actor, body: unknown) {
    const input = parse(holdSeat, body);
    await limit(this.db.pool, `hold:${actor.id}`, 25, 300);
    const hash = sha256(JSON.stringify([input.tripId, input.seat, input.from, input.to]));
    try {
      return await this.db.transaction(async tx => {
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`hold:${actor.id}`]);
        const prior = await one<{ id: string; request_hash: string }>(tx,
          'SELECT id,request_hash FROM bookings WHERE account_id=$1 AND idempotency_key=$2', [actor.id, input.key]);
        if (prior) {
          if (prior.request_hash !== hash) fail(409, 'idempotency_conflict');
          return this.read(tx, actor, prior.id);
        }
        const trip = required(await one<HoldTrip>(tx, `SELECT t.id,t.route_id,t.vehicle_id,t.fare_iqd,
          r1.position AS board,r2.position AS drop FROM trips t JOIN organizations o ON o.id=t.organization_id
          JOIN route_stops r1 ON r1.route_id=t.route_id AND r1.stop_id=$2
          JOIN route_stops r2 ON r2.route_id=t.route_id AND r2.stop_id=$3
          JOIN seats s ON s.vehicle_id=t.vehicle_id AND s.label=$4
          WHERE t.id=$1 AND ${eligible} ${academicAccess(5)} AND r1.position<r2.position FOR SHARE OF o,t`,
        [input.tripId, input.from, input.to, input.seat, actor.id]), 'trip_unavailable');
        const active = await one<{ count: number }>(tx, `SELECT count(*)::integer AS count FROM bookings
          WHERE account_id=$1 AND status='held' AND expires_at>now()`, [actor.id]);
        if ((active?.count ?? 0) >= 4) fail(429, 'hold_limit');
        await tx.query(`UPDATE bookings SET status='expired' WHERE trip_id=$1 AND seat_label=$2
          AND status='held' AND expires_at<=now()`, [trip.id, input.seat]);
        const row = required(await one<{ id: string }>(tx, `INSERT INTO bookings
          (account_id,trip_id,route_id,vehicle_id,seat_label,board_position,drop_position,idempotency_key,request_hash,fare_iqd,expires_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+interval '8 minutes') RETURNING id`,
        [actor.id, trip.id, trip.route_id, trip.vehicle_id, input.seat, trip.board, trip.drop, input.key, hash, trip.fare_iqd]));
        return this.read(tx, actor, row.id);
      });
    } catch (error) {
      if (databaseCode(error) === '23P01') fail(409, 'seat_unavailable');
      throw error;
    }
  }

  async confirm(actor: Actor, id: string) {
    return this.db.transaction(async tx => {
      const booking = required(await one<BookingLock>(tx, `SELECT b.id,b.trip_id,b.status,b.fare_iqd AS amount,
        b.expires_at>now() AND ${eligible} AS valid FROM bookings b JOIN trips t ON t.id=b.trip_id
        JOIN organizations o ON o.id=t.organization_id WHERE b.id=$1 AND b.account_id=$2 FOR SHARE OF t,o FOR UPDATE OF b`,
      [id, actor.id]));
      if (['confirmed', 'boarded', 'completed'].includes(booking.status)) return this.read(tx, actor, id);
      if (booking.status !== 'held' || !booking.valid) fail(409, 'hold_unavailable');
      await tx.query('UPDATE bookings SET status=\'confirmed\' WHERE id=$1', [id]);
      await tx.query('INSERT INTO tickets (booking_id) VALUES ($1)', [id]);
      await recordBoardingReceivable(tx,id,booking.amount);
      await tx.query(`INSERT INTO notifications (account_id,kind,trip_id) VALUES ($1,'ticket_issued',$2)`, [actor.id, booking.trip_id]);
      return this.read(tx, actor, id);
    });
  }

  async cancel(actor: Actor, id: string) {
    return this.db.transaction(async tx => {
      const booking = required(await one<BookingLock>(tx, `SELECT b.id,b.status,
        t.status='published' AND t.departure_at-now() >= t.cancel_before_minutes*interval '1 minute' AS valid
        FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE b.id=$1 AND b.account_id=$2 FOR SHARE OF t FOR UPDATE OF b`, [id, actor.id]));
      if (booking.status === 'cancelled') return { ok: true };
      if (booking.status !== 'held' && (booking.status !== 'confirmed' || !booking.valid)) fail(409, 'cancellation_unavailable');
      await tx.query(`UPDATE bookings SET status='cancelled' WHERE id=$1`, [id]);
      await tx.query('UPDATE tickets SET revoked_at=now() WHERE booking_id=$1', [id]);
      await tx.query(`UPDATE payments SET status='cancelled' WHERE booking_id=$1 AND status='pending'`, [id]);
      return { ok: true };
    });
  }

  async ticket(actor: Actor, id: string): Promise<Ticket> {
    const ticket = await this.read(this.db.pool, actor, id);
    if (!ticket.ticket_id) fail(404, 'ticket_unavailable');
    return { ...ticket, qr: `darb-ticket:${ticket.ticket_id}` };
  }

  async board(actor: Actor, trip: string, body: unknown) {
    const input = parse(z.object({ qr: z.string().max(100), receivedPayment: z.boolean() }), body);
    const id = parse(uuid, input.qr.match(/^darb-ticket:(.+)$/)?.[1]);
    return this.db.transaction(async tx => {
      const booking = required(await one<BookingLock>(tx, `SELECT b.id,b.status,b.fare_iqd AS amount
        FROM tickets k JOIN bookings b ON b.id=k.booking_id JOIN trips t ON t.id=b.trip_id
        JOIN organizations o ON o.id=t.organization_id JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id)
        WHERE k.id=$1 AND k.revoked_at IS NULL AND t.id=$2 AND t.driver_id=$3 AND t.status='active'
        AND o.status='verified' AND d.verification_status='verified' FOR SHARE OF t,o,d FOR UPDATE OF b`, [id, trip, actor.id]));
      if (booking.status === 'boarded') fail(409, 'already_boarded');
      if (booking.status !== 'confirmed') fail(409, 'ticket_unavailable');
      await collectBoardingFare(tx,booking.id,booking.amount,input.receivedPayment);
      await tx.query('INSERT INTO boarding_records (ticket_id,driver_id) VALUES ($1,$2)', [id, actor.id]);
      await tx.query(`UPDATE bookings SET status='boarded' WHERE id=$1`, [booking.id]);
      return { ok: true, seatPaymentIqd: booking.amount };
    });
  }

  async feedback(actor: Actor, id: string, payload: unknown, rating: boolean) {
    const booking = await this.read(this.db.pool, actor, id);
    if (rating) {
      if (booking.status !== 'completed') fail(409, 'trip_incomplete');
      const { score } = parse(z.object({ score: z.number().int().min(1).max(5) }), payload);
      await this.db.pool.query('INSERT INTO trip_ratings (booking_id,score) VALUES ($1,$2) ON CONFLICT (booking_id) DO UPDATE SET score=excluded.score', [id, score]);
    } else {
      await limit(this.db.pool, `complaints:${actor.id}`, 8, 3600);
      const { text } = parse(z.object({ text: z.string().trim().min(3).max(2000) }), payload);
      await this.db.pool.query('INSERT INTO complaints (account_id,booking_id,body) VALUES ($1,$2,$3)', [actor.id, id, text]);
    }
    return { ok: true };
  }
}
