import { Inject, Injectable } from '@nestjs/common';
import { Database, one } from '@darb/database';
import { type Actor, note, platformRoles, uuid } from '@darb/shared';
import { z } from 'zod';
import { audit, fail, parse, required } from './common';

@Injectable()
export class Administration {
  constructor(@Inject(Database) private readonly db: Database) {}

  async review(actor: Actor, input: unknown) {
    const { reason } = parse(z.object({ reason: note }), input);
    return this.db.transaction(async tx => {
      await audit(tx, actor.id, 'admin_dashboard_read', undefined, reason);
      const elevated = actor.roles.some(role => role === 'admin' || role === 'super_admin');
      const verification = elevated || actor.roles.includes('verification');
      const support = elevated || actor.roles.includes('support');
      const regulator = elevated || actor.roles.includes('regulatory');
      const reviews = verification ? (await tx.query(`SELECT r.id,r.organization_id,o.name,r.status,r.created_at,
        COALESCE((SELECT json_agg(json_build_object('id',d.id,'name',d.source_name,'expires_at',d.expires_at))
          FROM documents d WHERE d.organization_id=o.id),'[]'::json) AS documents
        FROM verification_requests r JOIN organizations o ON o.id=r.organization_id ORDER BY r.created_at DESC LIMIT 200`)).rows : [];
      const vehicles = verification ? (await tx.query(`SELECT v.id,v.label,v.verification_status,o.name AS organization
        FROM vehicles v JOIN organizations o ON o.id=v.organization_id ORDER BY v.verification_status,v.label LIMIT 200`)).rows : [];
      const drivers = verification ? (await tx.query(`SELECT d.organization_id,d.account_id,d.verification_status,
        a.display_name,o.name AS organization FROM drivers d JOIN accounts a ON a.id=d.account_id JOIN organizations o ON o.id=d.organization_id
        ORDER BY d.verification_status,a.display_name LIMIT 200`)).rows : [];
      const complaints = support ? (await tx.query('SELECT id,body,response,status,created_at FROM complaints ORDER BY created_at DESC LIMIT 200')).rows : [];
      const incidents = support ? (await tx.query('SELECT id,kind,body,trip_id,created_at FROM incidents ORDER BY created_at DESC LIMIT 200')).rows : [];
      const accounts = elevated ? (await tx.query(`SELECT id,email,display_name,suspended_at,email_verified_at,
        ARRAY(SELECT role FROM platform_grants WHERE account_id=accounts.id ORDER BY role) AS roles
        FROM accounts ORDER BY created_at DESC LIMIT 200`)).rows : [];
      const operations = regulator ? (await tx.query(`SELECT t.status,count(*)::int AS trips,
        count(DISTINCT t.organization_id)::int AS operators FROM trips t WHERE t.departure_at>=now()-interval '30 days' GROUP BY t.status`)).rows : [];
      const payments = elevated ? (await tx.query(`SELECT provider,status,count(*)::int AS transactions,sum(amount_iqd)::text AS amount_iqd
        FROM payments GROUP BY provider,status ORDER BY provider,status`)).rows : [];
      const logs = elevated ? (await tx.query('SELECT id,actor_id,action,resource_id,reason,created_at FROM audit_logs ORDER BY id DESC LIMIT 200')).rows : [];
      return { reviews, vehicles, drivers, complaints, incidents, accounts, operations, payments, logs };
    });
  }

  async verify(actor: Actor, type: string, id: string, payload: unknown) {
    const input = parse(z.object({ outcome: z.enum(['verified','rejected']), reason: note, organizationId: uuid.optional() }), payload);
    return this.db.transaction(async tx => {
      let result;
      if (type === 'organization') {
        const review = required(await one<{ organization_id: string }>(tx,
          `SELECT organization_id FROM verification_requests WHERE id=$1 AND status='pending' FOR UPDATE`, [id]));
        if (input.outcome === 'verified' && !await one(tx, `SELECT 1 FROM documents WHERE organization_id=$1
          AND (expires_at IS NULL OR expires_at >= current_date) LIMIT 1`, [review.organization_id])) fail(409, 'verification_document_required');
        await tx.query(`UPDATE verification_requests SET status=$2,reviewer_id=$3,reviewed_at=now(),reason=$4 WHERE id=$1`,
          [id, input.outcome, actor.id, input.reason]);
        result = await tx.query('UPDATE organizations SET status=$2 WHERE id=$1 AND status=\'pending\'', [review.organization_id, input.outcome]);
      } else if (type === 'vehicle') {
        result = await tx.query('UPDATE vehicles SET verification_status=$2 WHERE id=$1', [id, input.outcome]);
      } else if (type === 'driver' && input.organizationId) {
        result = await tx.query('UPDATE drivers SET verification_status=$3 WHERE account_id=$1 AND organization_id=$2',
          [id, input.organizationId, input.outcome]);
      }
      if (!result?.rowCount) fail(404, 'not_found');
      await audit(tx, actor.id, `review_${type}_${input.outcome}`, id, input.reason);
      return { ok: true };
    });
  }

  async account(actor: Actor, id: string, payload: unknown) {
    const input = parse(z.object({ suspend: z.boolean(), reason: note }), payload);
    return this.db.transaction(async tx => {
      if (id === actor.id || (!actor.roles.includes('super_admin') && await one(tx, 'SELECT 1 FROM platform_grants WHERE account_id=$1', [id]))) fail(403, 'no_permission');
      const updated = await tx.query('UPDATE accounts SET suspended_at=CASE WHEN $2 THEN now() END WHERE id=$1', [id, input.suspend]);
      if (!updated.rowCount) fail(404, 'not_found');
      if (input.suspend) await tx.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [id]);
      await audit(tx, actor.id, input.suspend ? 'account_suspended' : 'account_reactivated', id, input.reason);
      return { ok: true };
    });
  }

  async role(actor: Actor, id: string, payload: unknown) {
    const input = parse(z.object({ role: z.enum(platformRoles).exclude(['super_admin']), grant: z.boolean(), reason: note }), payload);
    if (id === actor.id) fail(403, 'no_permission');
    return this.db.transaction(async tx => {
      const recipient = await one(tx, `SELECT id FROM accounts WHERE id=$1 AND email_verified_at IS NOT NULL AND mfa_secret IS NOT NULL
        AND suspended_at IS NULL FOR UPDATE`, [id]);
      if (input.grant && !recipient) fail(409, 'recipient_requirements_unmet');
      if (input.grant) await tx.query('INSERT INTO platform_grants VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, input.role]);
      else await tx.query('DELETE FROM platform_grants WHERE account_id=$1 AND role=$2', [id, input.role]);
      await tx.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [id]);
      await audit(tx, actor.id, `role_${input.grant ? 'granted' : 'revoked'}_${input.role}`, id, input.reason);
      return { ok: true };
    });
  }

  async complaint(actor: Actor, id: string, payload: unknown) {
    const input = parse(z.object({ response: note }), payload);
    return this.db.transaction(async tx => {
      const result = await tx.query(`UPDATE complaints SET status='resolved',response=$2 WHERE id=$1 AND status='open'`, [id, input.response]);
      if (!result.rowCount) fail(404, 'not_found');
      await audit(tx, actor.id, 'complaint_resolved', id);
      return { ok: true };
    });
  }
}
