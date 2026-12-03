import { Inject, Injectable } from '@nestjs/common';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { Database, one } from '@darb/database';
import { type Actor, type Location, note, samples, uuid } from '@darb/shared';
import { z } from 'zod';
import { audit, databaseCode, fail, limit, parse, randomToken, required, sha256 } from './common';

@Injectable()
export class Tracking {
  constructor(@Inject(Database) private readonly db: Database) {}

  async driverTrips(actor: Actor) {
    return (await this.db.pool.query(`SELECT t.id,t.status,t.departure_at,t.group_id,r.name,o.name AS operator
      FROM trips t JOIN routes r ON r.id=t.route_id JOIN organizations o ON o.id=t.organization_id
      JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id)
      WHERE t.driver_id=$1 AND o.status='verified' AND d.verification_status='verified' AND
      (t.status='active' OR (t.status='published' AND t.departure_at>now()-interval '12 hours')) ORDER BY t.departure_at LIMIT 100`, [actor.id])).rows;
  }

  async driverDetail(actor: Actor, id: string) {
    const trip = required(await one<{ group_id: string | null; route_id: string }>(this.db.pool, `SELECT t.group_id,t.route_id
      FROM trips t JOIN organizations o ON o.id=t.organization_id JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id)
      WHERE t.id=$1 AND t.driver_id=$2 AND t.status IN ('published','active') AND o.status='verified' AND d.verification_status='verified'`, [id, actor.id]));
    const [stops, manifest] = await Promise.all([
      this.db.pool.query(`SELECT s.name_ar,s.name_en,r.offset_minutes FROM route_stops r JOIN stops s ON s.id=r.stop_id
        WHERE r.route_id=$1 ORDER BY r.position`, [trip.route_id]),
      trip.group_id
        ? this.db.pool.query(`SELECT a.id,a.display_name,x.status FROM group_memberships m JOIN accounts a ON a.id=m.account_id
          LEFT JOIN attendance x ON x.account_id=a.id AND x.trip_id=$2 WHERE m.group_id=$1 AND m.status='active'
          AND a.suspended_at IS NULL ORDER BY a.display_name LIMIT 1000`, [trip.group_id, id])
        : this.db.pool.query(`SELECT b.id,b.seat_label,b.status,a.display_name,b.board_position,b.drop_position
          FROM bookings b JOIN accounts a ON a.id=b.account_id WHERE b.trip_id=$1 AND b.status IN ('confirmed','boarded')
          ORDER BY b.board_position,b.seat_label LIMIT 500`, [id]),
    ]);
    return { stops: stops.rows, manifest: manifest.rows };
  }

  async transition(actor: Actor, id: string, action: 'start' | 'end') {
    try {
      return await this.db.transaction(async tx => {
        const trip = required(await one<{ status: string; can_start: boolean }>(tx, `SELECT t.status,
          t.departure_at BETWEEN now()-interval '12 hours' AND now()+interval '60 minutes' AS can_start
          FROM trips t JOIN organizations o ON o.id=t.organization_id JOIN vehicles v ON v.id=t.vehicle_id
          JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id)
          WHERE t.id=$1 AND t.driver_id=$2 AND o.status='verified' AND v.verification_status='verified'
          AND d.verification_status='verified' FOR UPDATE OF t FOR SHARE OF o,d,v`, [id, actor.id]));
        const next = action === 'start' ? 'active' : 'completed';
        if (trip.status === next) return { status: next };
        if (action === 'start' && (trip.status !== 'published' || !trip.can_start) ||
          action === 'end' && trip.status !== 'active') fail(409, 'trip_transition_unavailable');
        await tx.query(`UPDATE trips SET status=$2,started_at=CASE WHEN $2='active' THEN now() ELSE started_at END,
          ended_at=CASE WHEN $2='completed' THEN now() ELSE ended_at END WHERE id=$1`, [id, next]);
        if (action === 'end') {
          await tx.query(`UPDATE bookings SET status=CASE WHEN status='boarded' THEN 'completed'
            WHEN status='held' THEN 'expired' ELSE 'cancelled' END WHERE trip_id=$1 AND status IN ('boarded','held','confirmed')`, [id]);
          await tx.query(`UPDATE payments SET status='cancelled' FROM bookings b
            WHERE b.id=payments.booking_id AND b.trip_id=$1 AND payments.status='pending'`, [id]);
          await tx.query(`UPDATE tickets SET revoked_at=now() FROM bookings b WHERE b.id=tickets.booking_id
            AND b.trip_id=$1 AND b.status='cancelled' AND tickets.revoked_at IS NULL`, [id]);
        }
        await this.notify(tx, id, `trip_${next}`);
        await audit(tx, actor.id, `driver_${action}`, id);
        return { status: next };
      });
    } catch (error) {
      if (databaseCode(error) === '23505') fail(409, 'driver_or_vehicle_busy');
      throw error;
    }
  }

  private async notify(db: import('@darb/database').Sql, id: string, kind: string) {
    await db.query(`INSERT INTO notifications (account_id,kind,trip_id)
      SELECT account_id,$2,$1 FROM bookings WHERE trip_id=$1 AND status IN ('confirmed','boarded','completed')
      UNION SELECT m.account_id,$2,$1 FROM group_memberships m JOIN trips t ON t.group_id=m.group_id
      WHERE t.id=$1 AND m.status='active'`, [id, kind]);
  }

  async incident(actor: Actor, id: string, payload: unknown) {
    const i = parse(z.object({ kind: z.enum(['delay','incident']), text: note }), payload);
    await limit(this.db.pool, `incident:${actor.id}`, 12, 3600);
    return this.db.transaction(async tx => {
      const row = required(await one(tx, `INSERT INTO incidents (trip_id,reported_by,kind,body)
        SELECT t.id,$2,$3,$4 FROM trips t JOIN organizations o ON o.id=t.organization_id JOIN drivers d
        ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id) WHERE t.id=$1 AND t.driver_id=$2 AND
        t.status IN ('published','active') AND o.status='verified' AND d.verification_status='verified' RETURNING id`, [id, actor.id, i.kind, i.text]));
      await this.notify(tx, id, i.kind === 'delay' ? 'trip_delayed' : 'trip_incident');
      return row;
    });
  }

  async groupBoard(actor: Actor, trip: string, passenger: string) {
    const row = await one(this.db.pool, `INSERT INTO attendance (trip_id,account_id,status,recorded_by)
      SELECT t.id,m.account_id,'boarded',$2 FROM trips t JOIN group_memberships m ON m.group_id=t.group_id
      JOIN organizations o ON o.id=t.organization_id JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id)
      WHERE t.id=$1 AND t.driver_id=$2 AND m.account_id=$3 AND t.status='active' AND m.status='active'
      AND o.status='verified' AND d.verification_status='verified'
      ON CONFLICT (trip_id,account_id) DO UPDATE SET status='boarded',recorded_by=$2,recorded_at=now()
      WHERE attendance.status<>'boarded' RETURNING trip_id`, [trip, actor.id, passenger]);
    if (!row) fail(409, 'boarding_unavailable');
    return { ok: true };
  }

  async ingest(actor: Actor, id: string, payload: unknown) {
    await limit(this.db.pool, `gps:${actor.sessionId}`, 90, 60);
    const batch = parse(samples, payload).samples;
    return this.db.transaction(async tx => {
      const trip = required(await one<{ started_at: Date }>(tx, `SELECT t.started_at FROM trips t JOIN organizations o ON o.id=t.organization_id
        JOIN drivers d ON (d.organization_id,d.account_id)=(t.organization_id,t.driver_id) WHERE t.id=$1 AND t.status='active'
        AND t.driver_id=$2 AND o.status='verified' AND d.verification_status='verified' FOR SHARE OF t,o,d`, [id, actor.id]));
      const now = Date.now();
      const cutoff = Math.max(trip.started_at.getTime() - 5000, now - 6 * 3_600_000);
      const accepted = batch.filter(sample => Date.parse(sample.recordedAt) >= cutoff && Date.parse(sample.recordedAt) <= now + 30_000);
      const inserted = await tx.query(`INSERT INTO location_updates (trip_id,sample_id,session_id,recorded_at,latitude,longitude,accuracy_m)
        SELECT $1,id,$2,x."recordedAt",latitude,longitude,accuracy FROM jsonb_to_recordset($3::jsonb)
        AS x(id uuid,"recordedAt" timestamptz,latitude double precision,longitude double precision,accuracy double precision)
        ON CONFLICT (trip_id,sample_id) DO NOTHING`, [id, actor.sessionId, JSON.stringify(accepted)]);
      return { inserted: inserted.rowCount, ignored: batch.length - (inserted.rowCount ?? 0) };
    });
  }

  async location(actor: Pick<Actor,'id'>, id: string): Promise<Location> {
    const result = required(await one<{ latitude: number | null; longitude: number; accuracy_m: number; recorded_at: Date }>(this.db.pool,
      `SELECT l.latitude,l.longitude,l.accuracy_m,l.recorded_at FROM trips t JOIN organizations o ON o.id=t.organization_id
      LEFT JOIN LATERAL (SELECT latitude,longitude,accuracy_m,recorded_at FROM location_updates
        WHERE trip_id=t.id ORDER BY recorded_at DESC,sample_id DESC LIMIT 1) l ON t.status='active'
      WHERE t.id=$1 AND o.status='verified' AND t.status IN ('published','active') AND
        ((t.driver_id=$2 AND EXISTS (SELECT 1 FROM drivers d WHERE d.organization_id=t.organization_id AND d.account_id=$2 AND d.verification_status='verified'))
        OR EXISTS (SELECT 1 FROM bookings b WHERE b.trip_id=t.id AND b.account_id=$2 AND b.status IN ('confirmed','boarded'))
        OR EXISTS (SELECT 1 FROM group_memberships m WHERE m.group_id=t.group_id AND m.account_id=$2 AND m.status='active'))`, [id, actor.id]));
    if (result.latitude === null || Date.now() - result.recorded_at.getTime() > 900_000) return { status: 'offline', sample: null };
    return { status: Date.now() - result.recorded_at.getTime() > 45_000 ? 'stale' : 'live',
      sample: { latitude: result.latitude, longitude: result.longitude, accuracy_m: result.accuracy_m, recorded_at: result.recorded_at.toISOString() } };
  }

  async grant(actor: Actor, trip: string) {
    await limit(this.db.pool, `socket:${actor.sessionId}`, 20, 60);
    await this.location(actor, trip);
    const token = randomToken();
    await this.db.pool.query(`INSERT INTO socket_grants (token_hash,session_id,trip_id,expires_at)
      VALUES ($1,$2,$3,now()+interval '30 seconds')`, [sha256(token), actor.sessionId, trip]);
    return { token, url: process.env.PUBLIC_WS_URL ?? null };
  }

  sockets(server: Server) {
    const configuredOrigins = process.env.WS_ALLOWED_ORIGINS?.split(',').map(entry => entry.trim()).filter(Boolean);
    const allowedOrigins = configuredOrigins ? new Set(configuredOrigins.map(entry => {
      const url = URL.parse(entry);
      if (!url || url.protocol !== 'https:' || url.origin !== entry) throw new Error('Invalid WS_ALLOWED_ORIGINS entry');
      return entry;
    })) : undefined;
    const wss = new WebSocketServer({ noServer: true, maxPayload: 512 });
    server.on('upgrade', (request, socket, head) => {
      if (request.url !== '/v1/locations/live' || wss.clients.size >= 2000 ||
          (request.headers.origin && allowedOrigins && !allowedOrigins.has(request.headers.origin))) { socket.destroy(); return; }
      wss.handleUpgrade(request, socket, head, connection => wss.emit('connection', connection));
    });
    wss.on('connection', socket => {
      const timeout = setTimeout(() => socket.close(1008), 4000);
      let timer: NodeJS.Timeout | undefined;
      socket.on('error', () => socket.terminate());
      socket.on('close', () => { clearTimeout(timeout); clearInterval(timer); });
      socket.once('message', async message => {
        try {
          const { token } = parse(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }), JSON.parse(message.toString()));
          const grant = required(await one<{ session_id: string; trip_id: string }>(this.db.pool,
            'DELETE FROM socket_grants WHERE token_hash=$1 AND expires_at>now() RETURNING session_id,trip_id', [sha256(token)]));
          clearTimeout(timeout);
          let pending = false;
          let prior = '';
          const send = async () => {
            if (pending || socket.readyState !== WebSocket.OPEN) return;
            if (socket.bufferedAmount > 64 * 1024) { socket.terminate(); return; }
            pending = true;
            try {
              const account = required(await one<{ id: string }>(this.db.pool, `SELECT a.id FROM sessions s JOIN accounts a ON a.id=s.account_id
                WHERE s.id=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND a.suspended_at IS NULL`, [grant.session_id]));
              const output = JSON.stringify(await this.location(account, grant.trip_id));
              if (output !== prior) { socket.send(output); prior = output; }
            } catch { socket.close(1008); }
            finally { pending = false; }
          };
          if (socket.readyState !== WebSocket.OPEN) return;
          timer = setInterval(() => void send(), 5000);
          await send();
        } catch { socket.close(1008); }
      });
    });
    return wss;
  }
}

export const pushToken = z.string().regex(/^(Expo|Exponent)PushToken\[[a-zA-Z0-9_-]{8,100}\]$/);
export const tripUuid = uuid;
