import { Inject, Injectable } from '@nestjs/common';
import { Database, one, type Sql } from '@darb/database';
import { type Actor, email, groupInput, note, recurringInput, routeInput, stopInput, title, tripInput, uuid, vehicleInput } from '@darb/shared';
import { z } from 'zod';
import { audit, databaseCode, fail, limit, parse, required } from './common';

export async function organizationAccess(db: Sql, actor: Actor, organization: string, owner = false) {
  const result = await one(db, `SELECT o.id FROM organization_members m JOIN organizations o ON o.id=m.organization_id
    WHERE m.organization_id=$1 AND m.account_id=$2 AND o.status<>'suspended'
    AND (m.role IN ('bus_owner','company_owner') OR (m.role='manager' AND NOT $3))`, [organization, actor.id, owner]);
  if (!result) fail(404, 'organization_unavailable');
}

@Injectable()
export class Operator {
  constructor(@Inject(Database) private readonly db: Database) {}

  async organizations(actor: Actor) {
    return (await this.db.pool.query(`SELECT o.id,o.name,o.kind,o.status,array_agg(m.role) AS roles
      FROM organizations o JOIN organization_members m ON m.organization_id=o.id
      WHERE m.account_id=$1 GROUP BY o.id ORDER BY o.created_at DESC`, [actor.id])).rows;
  }

  async create(actor: Actor, input: unknown) {
    const data = parse(z.object({ name: title, kind: z.enum(['individual', 'company']) }), input);
    await limit(this.db.pool, `organizations:${actor.id}`, 5, 86400);
    return this.db.transaction(async tx => {
      const org = required(await one<{ id: string }>(tx, 'INSERT INTO organizations (owner_id,name,kind) VALUES ($1,$2,$3) RETURNING id,name,status',
        [actor.id, data.name, data.kind]));
      await tx.query('INSERT INTO organization_members VALUES ($1,$2,$3)', [org.id, actor.id, data.kind === 'individual' ? 'bus_owner' : 'company_owner']);
      await audit(tx, actor.id, 'organization_created', org.id);
      return org;
    });
  }

  async dashboard(actor: Actor, org: string) {
    await organizationAccess(this.db.pool, actor, org);
    const [organization, stops, vehicles, drivers, routes, trips, groups, schedules, payments, complaints, documents, people, reviews, governorates] = await Promise.all([
      one(this.db.pool, 'SELECT id,name,kind,status FROM organizations WHERE id=$1', [org]),
      this.db.pool.query(`SELECT s.id,s.name_ar,s.name_en,s.kind,g.name_ar AS governorate_ar,g.name_en AS governorate_en
        FROM stops s LEFT JOIN governorates g ON s.governorate_id=g.id WHERE s.organization_id=$1 ORDER BY s.name_ar LIMIT 500`, [org]),
      this.db.pool.query(`SELECT v.id,v.label,v.plate,v.verification_status,count(s.label)::int AS seats
        FROM vehicles v LEFT JOIN seats s ON s.vehicle_id=v.id WHERE v.organization_id=$1 GROUP BY v.id ORDER BY v.label LIMIT 300`, [org]),
      this.db.pool.query(`SELECT a.id,a.display_name,d.verification_status FROM drivers d JOIN accounts a ON a.id=d.account_id
        WHERE d.organization_id=$1 ORDER BY a.display_name LIMIT 300`, [org]),
      this.db.pool.query('SELECT id,name FROM routes WHERE organization_id=$1 ORDER BY name LIMIT 300', [org]),
      this.db.pool.query(`SELECT t.id,t.departure_at,t.status,t.fare_iqd,r.name,v.label,t.group_id,
        (SELECT count(*)::int FROM bookings b WHERE b.trip_id=t.id AND b.status IN ('confirmed','boarded','completed')) AS reservations
        FROM trips t JOIN routes r ON r.id=t.route_id JOIN vehicles v ON v.id=t.vehicle_id WHERE t.organization_id=$1
        ORDER BY departure_at DESC LIMIT 150`, [org]),
      this.db.pool.query('SELECT id,name,visibility,capacity,fare_iqd FROM transport_groups WHERE organization_id=$1 ORDER BY name LIMIT 150', [org]),
      this.db.pool.query('SELECT id,departure_local,starts_on,ends_on,weekdays FROM recurring_schedules WHERE organization_id=$1 ORDER BY starts_on DESC LIMIT 150', [org]),
      this.db.pool.query(`SELECT p.status,count(*)::int AS transactions,COALESCE(sum(p.amount_iqd),0)::text AS amount_iqd
        FROM payments p JOIN bookings b ON b.id=p.booking_id JOIN trips t ON t.id=b.trip_id WHERE t.organization_id=$1 GROUP BY p.status`, [org]),
      this.db.pool.query(`SELECT c.id,c.status,c.body,c.response,c.created_at FROM complaints c JOIN bookings b ON b.id=c.booking_id
        JOIN trips t ON t.id=b.trip_id WHERE t.organization_id=$1 ORDER BY c.created_at DESC LIMIT 100`, [org]),
      this.db.pool.query('SELECT id,source_name,expires_at,created_at FROM documents WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 100', [org]),
      this.db.pool.query(`SELECT a.id,a.display_name,m.role FROM organization_members m JOIN accounts a ON a.id=m.account_id
        WHERE m.organization_id=$1 ORDER BY a.display_name LIMIT 300`, [org]),
      this.db.pool.query('SELECT id,status,reason,created_at,reviewed_at FROM verification_requests WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 50', [org]),
      this.db.pool.query('SELECT id,name_ar,name_en FROM governorates WHERE verified_at IS NOT NULL ORDER BY name_ar'),
    ]);
    return { organization, stops: stops.rows, vehicles: vehicles.rows, drivers: drivers.rows, routes: routes.rows,
      trips: trips.rows, groups: groups.rows, schedules: schedules.rows, payments: payments.rows,
      complaints: complaints.rows, documents: documents.rows, people: people.rows, reviews: reviews.rows, governorates: governorates.rows };
  }

  async edit(actor: Actor, org: string, resource: string, payload: unknown) {
    try {
      return await this.db.transaction(async tx => {
        await organizationAccess(tx, actor, org, resource === 'people');
        let entity;
        switch (resource) {
          case 'review': {
            const organization = required(await one<{ status: string }>(tx, 'SELECT status FROM organizations WHERE id=$1 FOR UPDATE', [org]));
            if (organization.status === 'verified') fail(409, 'already_verified');
            if (!await one(tx, 'SELECT id FROM documents WHERE organization_id=$1 AND (expires_at IS NULL OR expires_at>=current_date) LIMIT 1', [org])) {
              fail(409, 'verification_document_required');
            }
            await tx.query(`UPDATE organizations SET status='pending' WHERE id=$1`, [org]);
            entity = await one(tx, 'INSERT INTO verification_requests (organization_id) VALUES ($1) RETURNING id', [org]);
            break;
          }
          case 'stops': {
            const i = parse(stopInput, payload);
            if (i.governorateId && !await one(tx, 'SELECT id FROM governorates WHERE id=$1 AND verified_at IS NOT NULL', [i.governorateId])) {
              fail(400, 'invalid_governorate');
            }
            entity = await one(tx, `INSERT INTO stops (organization_id,name_ar,name_en,kind,latitude,longitude,governorate_id)
              VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [org, i.nameAr, i.nameEn, i.kind, i.latitude ?? null, i.longitude ?? null, i.governorateId ?? null]);
            break;
          }
          case 'vehicles': {
            const i = parse(vehicleInput, payload);
            const vehicle = required(await one<{ id: string }>(tx,
              'INSERT INTO vehicles (organization_id,label,plate) VALUES ($1,$2,$3) RETURNING id', [org, i.label, i.plate]));
            await tx.query(`INSERT INTO seats (vehicle_id,label,row_number,column_number)
              SELECT $1,label,row,col FROM jsonb_to_recordset($2::jsonb) AS p(label text,row int,col int)`,
            [vehicle.id, JSON.stringify(i.seats.map(seat => ({ label: seat.label, row: seat.row, col: seat.column })))]);
            entity = vehicle;
            break;
          }
          case 'people': {
            const i = parse(z.object({ email, role: z.enum(['manager','driver']) }), payload);
            entity = required(await one<{ id: string }>(tx, `SELECT id FROM accounts WHERE email=$1
              AND email_verified_at IS NOT NULL AND suspended_at IS NULL`, [i.email]), 'account_unavailable');
            const invitation = await one<{ id: string }>(tx, `INSERT INTO organization_invitations (organization_id,account_id,role)
              VALUES ($1,$2,$3) ON CONFLICT (organization_id,account_id,role) DO UPDATE SET created_at=now()
              WHERE organization_invitations.accepted_at IS NULL RETURNING id`, [org, entity.id, i.role]);
            entity = invitation ?? entity;
            break;
          }
          case 'routes': {
            const i = parse(routeInput, payload);
            const route = required(await one<{ id: string }>(tx, 'INSERT INTO routes (organization_id,name) VALUES ($1,$2) RETURNING id', [org, i.name]));
            await tx.query(`INSERT INTO route_stops (route_id,organization_id,position,stop_id,offset_minutes)
              SELECT $1,$2,position,stop_id,offset_minutes FROM jsonb_to_recordset($3::jsonb)
              AS p(position int,stop_id uuid,offset_minutes int)`,
            [route.id, org, JSON.stringify(i.stops.map((s, position) => ({ position, stop_id: s.stopId, offset_minutes: s.offset })))]);
            entity = route;
            break;
          }
          case 'trips': {
            const i = parse(tripInput, payload);
            if (Date.parse(i.departureAt) <= Date.now()) fail(400, 'departure_in_past');
            await this.checkGroupRoute(tx, i.groupId, i.routeId, org);
            entity = await one(tx, `INSERT INTO trips (organization_id,route_id,vehicle_id,driver_id,group_id,departure_at,
              fare_iqd,pay_on_board,cancel_before_minutes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [org, i.routeId, i.vehicleId, i.driverId, i.groupId ?? null, i.departureAt, i.fareIqd, i.payOnBoard, i.cancelBeforeMinutes]);
            break;
          }
          case 'schedules': {
            const i = parse(recurringInput, payload);
            await this.checkGroupRoute(tx, i.groupId, i.routeId, org);
            entity = await one(tx, `INSERT INTO recurring_schedules (organization_id,route_id,vehicle_id,driver_id,group_id,weekdays,
              departure_local,starts_on,ends_on,fare_iqd,pay_on_board) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
            [org, i.routeId, i.vehicleId, i.driverId, i.groupId ?? null, [...new Set(i.weekdays)], i.departureLocal, i.startsOn, i.endsOn, i.fareIqd, i.payOnBoard]);
            break;
          }
          case 'groups': {
            const i = parse(groupInput, payload);
            entity = await one(tx, `INSERT INTO transport_groups (organization_id,route_id,name,kind,visibility,capacity,period_days,fare_iqd)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [org, i.routeId, i.name, i.kind, i.visibility, i.capacity, i.periodDays, i.fareIqd]);
            break;
          }
          default: fail(404, 'not_found');
        }
        await audit(tx, actor.id, `operator_${resource}`, org);
        return entity;
      });
    } catch (error) {
      if (databaseCode(error) === '23505') fail(409, 'duplicate_record');
      if (['23503','23514'].includes(String(databaseCode(error)))) fail(400, 'invalid_reference');
      throw error;
    }
  }

  private async checkGroupRoute(db: Sql, group: string | undefined, route: string, org: string) {
    if (group && !await one(db, `SELECT 1 FROM transport_groups g JOIN routes r ON r.id=$2
      WHERE g.id=$1 AND g.organization_id=$3 AND r.organization_id=$3`, [group, route, org])) fail(400, 'invalid_reference');
  }

  async publish(actor: Actor, org: string, trip: string) {
    return this.db.transaction(async tx => {
      await organizationAccess(tx, actor, org);
      const row = await one(tx, `UPDATE trips t SET status='published' FROM organizations o,vehicles v,drivers d
        WHERE t.id=$1 AND t.organization_id=$2 AND o.id=t.organization_id AND v.id=t.vehicle_id
        AND (d.organization_id,d.account_id)=(t.organization_id,t.driver_id) AND o.status='verified'
        AND v.verification_status='verified' AND d.verification_status='verified' AND t.status IN ('draft','published')
        AND t.departure_at>now() AND ((t.group_id IS NULL AND t.pay_on_board) OR EXISTS (
          SELECT 1 FROM transport_groups g WHERE g.id=t.group_id AND g.capacity <= (SELECT count(*) FROM seats WHERE vehicle_id=t.vehicle_id)))
        RETURNING t.id,t.status`, [trip, org]);
      if (!row) fail(409, 'publish_requirements_unmet');
      await audit(tx, actor.id, 'trip_published', trip);
      return row;
    });
  }

  async invitations(actor: Actor) {
    return (await this.db.pool.query(`SELECT i.id,i.role,o.name FROM organization_invitations i JOIN organizations o ON o.id=i.organization_id
      WHERE i.account_id=$1 AND i.accepted_at IS NULL AND o.status<>'suspended' ORDER BY i.created_at DESC LIMIT 100`, [actor.id])).rows;
  }

  async accept(actor: Actor, id: string) {
    return this.db.transaction(async tx => {
      const invitation = required(await one<{ organization_id: string; role: string }>(tx, `UPDATE organization_invitations i
        SET accepted_at=COALESCE(accepted_at,now()) FROM organizations o WHERE i.id=$1 AND i.account_id=$2
        AND o.id=i.organization_id AND o.status<>'suspended' RETURNING i.organization_id,i.role`, [id, actor.id]));
      await tx.query('INSERT INTO organization_members VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [invitation.organization_id, actor.id, invitation.role]);
      if (invitation.role === 'driver') await tx.query('INSERT INTO drivers (organization_id,account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [invitation.organization_id, actor.id]);
      return { ok: true };
    });
  }

  async complaint(actor: Actor, org: string, id: string, payload: unknown) {
    const { response } = parse(z.object({ response: note }), payload);
    return this.db.transaction(async tx => {
      await organizationAccess(tx, actor, org);
      const result = await tx.query(`UPDATE complaints c SET response=$3 FROM bookings b,trips t
        WHERE c.id=$1 AND c.booking_id=b.id AND b.trip_id=t.id AND t.organization_id=$2 AND c.status='open'`, [id, org, response]);
      if (!result.rowCount) fail(404, 'not_found');
      await audit(tx, actor.id, 'operator_complaint_response', id);
      return { ok: true };
    });
  }
}

export const orgId = uuid;
