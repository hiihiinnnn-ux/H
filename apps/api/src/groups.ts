import { Inject, Injectable } from '@nestjs/common';
import { Database, one, type Sql } from '@darb/database';
import { type Actor, note, uuid } from '@darb/shared';
import { z } from 'zod';
import { audit, fail, limit, parse, required } from './common';
import { organizationAccess } from './operator';

type GroupRow = { organization_id: string; capacity: number; period_days: number; fare_iqd: number; visibility: string };
async function activeMember(db: Sql, group: string, actor: string) {
  return one(db, `SELECT 1 FROM group_memberships m JOIN transport_groups g ON g.id=m.group_id
    JOIN organizations o ON o.id=g.organization_id WHERE m.group_id=$1 AND m.account_id=$2
    AND m.status='active' AND o.status='verified'`, [group, actor]);
}

@Injectable()
export class Groups {
  constructor(@Inject(Database) private readonly db: Database) {}

  async list(actor?: Actor | null) {
    return (await this.db.pool.query(`SELECT g.id,g.name,g.kind,g.visibility,g.capacity,g.period_days,g.fare_iqd,
      o.name AS operator,m.status AS membership FROM transport_groups g JOIN organizations o ON o.id=g.organization_id
      LEFT JOIN group_memberships m ON m.group_id=g.id AND m.account_id=$1
      WHERE o.status='verified' AND (g.visibility<>'invite' OR m.status IN ('invited','requested','active')) ORDER BY g.name LIMIT 150`,
    [actor?.id ?? null])).rows;
  }

  async join(actor: Actor, id: string) {
    await limit(this.db.pool, `group-join:${actor.id}`, 15, 3600);
    return this.db.transaction(async tx => {
      const group = required(await one<GroupRow>(tx, `SELECT g.* FROM transport_groups g JOIN organizations o ON o.id=g.organization_id
        WHERE g.id=$1 AND o.status='verified' FOR UPDATE OF g`, [id]));
      const member = await one<{ status: string }>(tx, 'SELECT status FROM group_memberships WHERE group_id=$1 AND account_id=$2', [id, actor.id]);
      if (member?.status === 'active' || member?.status === 'requested') return member;
      if (member?.status === 'removed') fail(403, 'membership_unavailable');
      if (group.visibility === 'invite' && member?.status !== 'invited') fail(404, 'not_found');
      const status = group.visibility === 'approval' && member?.status !== 'invited' ? 'requested' : 'active';
      if (status === 'active') await this.checkCapacity(tx, id, group.capacity);
      return one(tx, `INSERT INTO group_memberships (group_id,account_id,status) VALUES ($1,$2,$3)
        ON CONFLICT (group_id,account_id) DO UPDATE SET status=excluded.status RETURNING status`, [id, actor.id, status]);
    });
  }

  private async checkCapacity(db: Sql, group: string, capacity: number) {
    const size = await one<{ total: number }>(db, `SELECT count(*)::int AS total FROM group_memberships WHERE group_id=$1 AND status='active'`, [group]);
    if ((size?.total ?? 0) >= capacity) fail(409, 'group_full');
  }

  async roster(actor: Actor, org: string, id: string) {
    await organizationAccess(this.db.pool, actor, org);
    const [members, reports] = await Promise.all([
      this.db.pool.query(`SELECT m.account_id,a.display_name,m.status,
        (SELECT max(ends_at) FROM subscriptions WHERE group_id=m.group_id AND account_id=m.account_id) AS paid_until
        FROM group_memberships m JOIN accounts a ON a.id=m.account_id JOIN transport_groups g ON g.id=m.group_id
        WHERE g.id=$1 AND g.organization_id=$2 ORDER BY a.display_name LIMIT 1000`, [id, org]),
      this.db.pool.query(`SELECT p.message_id,p.reason,m.body,m.hidden_at FROM group_message_reports p
        JOIN group_messages m ON m.id=p.message_id JOIN transport_groups g ON g.id=m.group_id
        WHERE g.id=$1 AND g.organization_id=$2 ORDER BY p.created_at DESC LIMIT 100`, [id, org]),
    ]);
    return { members: members.rows, reports: reports.rows };
  }

  async manage(actor: Actor, org: string, id: string, payload: unknown) {
    const input = parse(z.discriminatedUnion('action', [
      z.object({ accountId: uuid, action: z.enum(['invite','approve','remove','record_cash']) }),
      z.object({ accountId: uuid, action: z.literal('renew_cash'), key: uuid, paidUntil: z.iso.datetime({ offset: true }) }),
    ]), payload);
    return this.db.transaction(async tx => {
      await organizationAccess(tx, actor, org);
      const group = required(await one<GroupRow>(tx, `SELECT * FROM transport_groups WHERE id=$1 AND organization_id=$2 FOR UPDATE`, [id, org]));
      if (!await one(tx, 'SELECT id FROM accounts WHERE id=$1 AND suspended_at IS NULL AND (email_verified_at IS NOT NULL OR phone_verified_at IS NOT NULL)', [input.accountId])) {
        fail(404, 'account_unavailable');
      }
      const member = await one<{ status: string }>(tx, 'SELECT status FROM group_memberships WHERE group_id=$1 AND account_id=$2', [id, input.accountId]);
      if (input.action === 'record_cash' || input.action === 'renew_cash') {
        if (member?.status !== 'active') fail(409, 'membership_unavailable');
        const reference = input.action === 'renew_cash' ? `${id}:${input.accountId}:${input.key}` : null;
        if (reference) {
          const previous = await one(tx, `SELECT s.id,s.starts_at,s.ends_at FROM subscriptions s JOIN payments p ON p.id=s.payment_id
            WHERE s.group_id=$1 AND s.account_id=$2 AND p.provider='cash_subscription' AND p.provider_reference=$3`,
          [id,input.accountId,reference]);
          if (previous) return previous;
        }
        const latest = await one<{ id: string; starts_at: Date; ends_at: Date; active: boolean }>(tx,
          `SELECT id,starts_at,ends_at,ends_at>now() AS active FROM subscriptions
            WHERE group_id=$1 AND account_id=$2 ORDER BY ends_at DESC LIMIT 1`,[id,input.accountId]);
        if (input.action === 'renew_cash' && latest?.ends_at.getTime() !== Date.parse(input.paidUntil)) {
          fail(409,'subscription_changed');
        }
        if (input.action === 'record_cash' && latest?.active) {
          return {id:latest.id,starts_at:latest.starts_at,ends_at:latest.ends_at};
        }
        const payment = required(await one<{ id: string }>(tx, `INSERT INTO payments (provider,amount_iqd,status,provider_reference)
          VALUES ('cash_subscription',$1,'confirmed',$2) RETURNING id`, [group.fare_iqd,reference]));
        const subscription = await one(tx, `INSERT INTO subscriptions (group_id,account_id,starts_at,ends_at,fare_iqd,payment_id)
          SELECT $1,$2,starts_at,starts_at+$3*interval '24 hours',$4,$5
          FROM (SELECT greatest(now(),(SELECT ends_at FROM subscriptions WHERE id=$6::uuid)) AS starts_at) period
          RETURNING id,starts_at,ends_at`,[id,input.accountId,group.period_days,group.fare_iqd,payment.id,
          input.action === 'renew_cash' ? latest?.id ?? null : null]);
        if (reference) await tx.query("INSERT INTO notifications (account_id,kind) VALUES ($1,'subscription_renewed')",[input.accountId]);
        await audit(tx, actor.id, reference ? 'subscription_cash_renewed' : 'subscription_cash_received', id, input.accountId);
        return subscription;
      }
      if (input.action === 'approve' && member?.status !== 'active') {
        if (!['invited','requested'].includes(member?.status ?? '')) fail(409, 'membership_unavailable');
        await this.checkCapacity(tx, id, group.capacity);
      }
      if (input.action === 'invite' && member?.status === 'active') return { status: 'active' };
      const status = { invite: 'invited', approve: 'active', remove: 'removed' }[input.action];
      await tx.query(`INSERT INTO group_memberships (group_id,account_id,status) VALUES ($1,$2,$3)
        ON CONFLICT (group_id,account_id) DO UPDATE SET status=excluded.status`, [id, input.accountId, status]);
      await audit(tx, actor.id, `group_${input.action}`, id, input.accountId);
      return { status };
    });
  }

  async detail(actor: Actor, id: string) {
    if (!await activeMember(this.db.pool, id, actor.id)) fail(404, 'not_found');
    const [trips, subscriptions, messages, stops] = await Promise.all([
      this.db.pool.query(`SELECT t.id,t.status,t.departure_at,a.status AS attendance
        FROM trips t LEFT JOIN attendance a ON a.trip_id=t.id AND a.account_id=$2 WHERE t.group_id=$1
        AND t.status IN ('published','active') ORDER BY t.departure_at LIMIT 100`, [id, actor.id]),
      this.db.pool.query('SELECT id,starts_at,ends_at,fare_iqd FROM subscriptions WHERE group_id=$1 AND account_id=$2 ORDER BY ends_at DESC LIMIT 20', [id, actor.id]),
      this.db.pool.query(`SELECT m.id,m.body,m.created_at,a.display_name FROM group_messages m JOIN accounts a ON a.id=m.sender_id
        WHERE m.group_id=$1 AND m.hidden_at IS NULL ORDER BY m.created_at DESC LIMIT 50`, [id]),
      this.db.pool.query(`SELECT s.id,s.name_ar,s.name_en,r.offset_minutes FROM transport_groups g JOIN route_stops r ON r.route_id=g.route_id
        JOIN stops s ON s.id=r.stop_id WHERE g.id=$1 ORDER BY r.position`, [id]),
    ]);
    return { trips: trips.rows, subscriptions: subscriptions.rows, messages: messages.rows, stops: stops.rows };
  }

  async message(actor: Actor, id: string, payload: unknown) {
    const { text } = parse(z.object({ text: note }), payload);
    await limit(this.db.pool, `group-message:${actor.id}`, 20, 3600);
    if (!await activeMember(this.db.pool, id, actor.id) && !await one(this.db.pool, `SELECT 1 FROM trips t JOIN organizations o ON o.id=t.organization_id
      WHERE t.group_id=$1 AND t.driver_id=$2 AND t.status IN ('published','active') AND o.status='verified'`, [id, actor.id])) fail(404, 'not_found');
    return one(this.db.pool, 'INSERT INTO group_messages (group_id,sender_id,body) VALUES ($1,$2,$3) RETURNING id', [id, actor.id, text]);
  }

  async moderate(actor: Actor, id: string, payload: unknown, org?: string) {
    const { reason } = parse(z.object({ reason: note }), payload);
    if (org) {
      return this.db.transaction(async tx => {
        await organizationAccess(tx, actor, org);
        const row = await one(tx, `UPDATE group_messages m SET hidden_at=now() FROM transport_groups g
          WHERE m.id=$1 AND g.id=m.group_id AND g.organization_id=$2 RETURNING m.id`, [id, org]);
        if (!row) fail(404, 'not_found');
        await audit(tx, actor.id, 'group_message_hidden', id, reason);
        return { ok: true };
      });
    }
    await limit(this.db.pool, `group-report:${actor.id}`, 10, 3600);
    const row = await one<{ group_id: string }>(this.db.pool, 'SELECT group_id FROM group_messages WHERE id=$1 AND hidden_at IS NULL', [id]);
    if (!row || !await activeMember(this.db.pool, row.group_id, actor.id)) fail(404, 'not_found');
    await this.db.pool.query('INSERT INTO group_message_reports (message_id,reporter_id,reason) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, actor.id, reason]);
    return { ok: true };
  }

  async absence(actor: Actor, trip: string) {
    const result = await this.db.pool.query(`INSERT INTO attendance (trip_id,account_id,status,recorded_by)
      SELECT t.id,$2,'absent',$2 FROM trips t JOIN group_memberships m ON m.group_id=t.group_id AND m.account_id=$2
      JOIN organizations o ON o.id=t.organization_id WHERE t.id=$1 AND t.status='published' AND t.departure_at>now()
      AND m.status='active' AND o.status='verified' ON CONFLICT (trip_id,account_id) DO UPDATE SET status='absent'
      WHERE attendance.status<>'boarded'`, [trip, actor.id]);
    if (!result.rowCount) fail(404, 'not_found');
    return { ok: true };
  }
}
