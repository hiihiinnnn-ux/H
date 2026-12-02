import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { Database, one } from '@darb/database';
import { type Actor, type Credentials, type PlatformRole, code, email, newPassword, phone, signIn, signUp, title } from '@darb/shared';
import { audit, bearer, databaseCode, fail, limit, parse, randomToken, sha256 } from './common';
import { base32, passwordHash, passwordMatches, seal, totpCounter, unseal } from './crypto';
import { emailCode, verifySms } from './delivery';

type Account = { id: string; email: string; display_name: string; phone: string | null; password_hash: string;
  email_verified_at: Date | null; phone_verified_at: Date | null; suspended_at: Date | null; mfa_secret: string | null };
type AccountSession = Account & { session_id: string; mfa_at: Date | null; roles: PlatformRole[] };
const challengeToken = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);

@Injectable()
export class Auth {
  constructor(@Inject(Database) private readonly db: Database) {}

  async actor(token?: string, mustExist = true): Promise<Actor | null> {
    const row = token ? await one<AccountSession>(this.db.pool, `SELECT a.id,a.email,a.display_name,a.phone,
      a.email_verified_at,a.phone_verified_at,s.id AS session_id,s.mfa_at,
      ARRAY(SELECT role FROM platform_grants WHERE account_id = a.id ORDER BY role) AS roles
      FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1
      AND s.revoked_at IS NULL AND s.expires_at > now() AND a.suspended_at IS NULL`, [sha256(token)]) : undefined;
    if (!row) {
      if (mustExist) fail(401, 'sign_in_required');
      return null;
    }
    return { id: row.id, email: row.email, displayName: row.display_name, phone: row.phone,
      sessionId: row.session_id, emailVerified: !!row.email_verified_at, phoneVerified: !!row.phone_verified_at,
      mfa: !!row.mfa_at, roles: row.roles };
  }

  async require(request: Request, verified = false) {
    const actor = await this.actor(bearer(request));
    if (!actor) fail(401, 'sign_in_required');
    if (verified && !actor.emailVerified && !actor.phoneVerified) fail(403, 'verification_required');
    return actor;
  }

  async privileged(request: Request, ...roles: PlatformRole[]) {
    const actor = await this.require(request, true);
    if (!actor.mfa || !actor.roles.some(role => roles.includes(role))) fail(403, 'privileged_access_required');
    return actor;
  }

  private async createSession(id: string, device: string, mfa = false): Promise<Credentials> {
    const token = randomToken();
    const row = await one<{ expires_at: Date }>(this.db.pool, `INSERT INTO sessions
      (account_id,token_hash,device_name,expires_at,mfa_at)
      VALUES ($1,$2,$3,now() + interval '7 days',CASE WHEN $4 THEN now() END) RETURNING expires_at`,
    [id, sha256(token), device, mfa]);
    const actor = await this.actor(token);
    if (!row || !actor) fail(401, 'sign_in_required');
    return { token, actor, expiresAt: row.expires_at.toISOString() };
  }

  async register(body: unknown, ip: string) {
    await limit(this.db.pool, `register:${ip}`, 8, 3600);
    const input = parse(signUp, body);
    const row = await one<{ id: string }>(this.db.pool,
      'INSERT INTO accounts (email,display_name,password_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
      [input.email, input.displayName, await passwordHash(input.password)]);
    if (!row) fail(409, 'account_unavailable');
    return this.createSession(row.id, input.device);
  }

  async login(body: unknown, ip: string) {
    const input = parse(signIn, body);
    await limit(this.db.pool, `login-ip:${ip}`, 35, 900);
    await limit(this.db.pool, `login-account:${input.email}`, 12, 900);
    const account = await one<Account>(this.db.pool, 'SELECT * FROM accounts WHERE email=$1', [input.email]);
    if (!(await passwordMatches(input.password, account?.password_hash)) || !account || account.suspended_at) {
      fail(401, 'invalid_credentials');
    }
    if (account.mfa_secret) {
      if (!input.code) fail(401, 'mfa_required');
      const counter = totpCounter(unseal(account.mfa_secret), input.code);
      if (counter === null) fail(401, 'invalid_code');
      const updated = await this.db.pool.query(`UPDATE accounts SET mfa_counter=$2 WHERE id=$1
        AND mfa_secret=$3 AND (mfa_counter IS NULL OR mfa_counter < $2)`, [account.id, counter, account.mfa_secret]);
      if (!updated.rowCount) fail(401, 'invalid_code');
    }
    const result = await this.createSession(account.id, input.device, !!account.mfa_secret);
    if (result.actor.mfa && result.actor.roles.length) await audit(this.db.pool, account.id, 'privileged_login', result.actor.sessionId);
    return result;
  }

  async profile(actor: Actor, body: unknown) {
    const input = parse(z.object({ displayName: title }), body);
    await this.db.pool.query('UPDATE accounts SET display_name=$2 WHERE id=$1', [actor.id, input.displayName]);
    return { ...actor, displayName: input.displayName };
  }

  async sessions(actor: Actor) {
    return (await this.db.pool.query(`SELECT id,device_name,created_at,expires_at FROM sessions
      WHERE account_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC`, [actor.id])).rows;
  }

  async revoke(actor: Actor, id = actor.sessionId) {
    await this.db.pool.query('UPDATE sessions SET revoked_at=now() WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL', [id, actor.id]);
    return { ok: true };
  }

  private async challenge(account: { id: string; email: string }, purpose: 'recover' | 'verify_email') {
    const token = randomToken();
    await this.db.pool.query(`INSERT INTO account_challenges (token_hash,account_id,purpose,expires_at)
      VALUES ($1,$2,$3,now()+interval '30 minutes')`, [sha256(token), account.id, purpose]);
    try { await emailCode(account.email, token, purpose === 'recover'); }
    catch (error) {
      await this.db.pool.query('DELETE FROM account_challenges WHERE token_hash=$1', [sha256(token)]);
      throw error;
    }
  }

  async emailChallenge(actor: Actor) {
    await limit(this.db.pool, `verify-email:${actor.id}`, 3, 3600);
    if (!actor.emailVerified) await this.challenge(actor, 'verify_email');
    return { ok: true };
  }

  async verifyEmail(actor: Actor, payload: unknown) {
    const { token } = parse(z.object({ token: challengeToken }), payload);
    await this.db.transaction(async tx => {
      const deleted = await tx.query(`DELETE FROM account_challenges WHERE token_hash=$1 AND account_id=$2
        AND purpose='verify_email' AND expires_at>now()`, [sha256(token), actor.id]);
      if (!deleted.rowCount) fail(400, 'invalid_code');
      await tx.query('UPDATE accounts SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1', [actor.id]);
    });
    return { ok: true };
  }

  async recovery(input: unknown, ip: string) {
    const { email: address } = parse(z.object({ email }), input);
    await limit(this.db.pool, `recovery-ip:${ip}`, 8, 3600);
    await limit(this.db.pool, `recovery-address:${address}`, 3, 3600);
    const account = await one<Account>(this.db.pool,
      'SELECT id,email FROM accounts WHERE email=$1 AND email_verified_at IS NOT NULL AND suspended_at IS NULL', [address]);
    if (account) await this.challenge(account, 'recover').catch(() => undefined);
    return { ok: true };
  }

  async reset(input: unknown, ip: string) {
    const { token, password } = parse(z.object({ token: challengeToken, password: newPassword }), input);
    await limit(this.db.pool, `reset:${ip}`, 12, 3600);
    const hash = await passwordHash(password);
    await this.db.transaction(async tx => {
      const row = await one<{ account_id: string }>(tx, `DELETE FROM account_challenges WHERE token_hash=$1
        AND purpose='recover' AND expires_at>now() RETURNING account_id`, [sha256(token)]);
      if (!row) fail(400, 'invalid_code');
      await tx.query('UPDATE accounts SET password_hash=$2 WHERE id=$1', [row.account_id, hash]);
      await tx.query('DELETE FROM account_challenges WHERE account_id=$1 AND purpose=\'recover\'', [row.account_id]);
      await tx.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [row.account_id]);
    });
    return { ok: true };
  }

  async phone(actor: Actor, input: unknown, confirm: boolean) {
    const value = parse(z.object({ phone, code: code.optional() }), input);
    if (confirm && !value.code) fail(400, 'invalid_input');
    await limit(this.db.pool, `phone:${confirm}:${actor.id}`, confirm ? 8 : 4, 3600);
    await limit(this.db.pool, `phone-target:${confirm}:${value.phone}`, confirm ? 12 : 5, 3600);
    await verifySms(value.phone, confirm ? value.code : undefined);
    if (confirm) {
      try { await this.db.pool.query('UPDATE accounts SET phone=$2,phone_verified_at=now() WHERE id=$1', [actor.id, value.phone]); }
      catch (error) { if (databaseCode(error) === '23505') fail(409, 'phone_unavailable'); throw error; }
    }
    return { ok: true };
  }

  async enroll(actor: Actor, payload: unknown) {
    if (!actor.emailVerified && !actor.phoneVerified) fail(403, 'verification_required');
    await limit(this.db.pool, `mfa-enroll:${actor.id}`, 8, 900);
    const { password } = parse(z.object({ password: z.string().min(1).max(128) }), payload);
    const account = await one<Account>(this.db.pool, 'SELECT password_hash,mfa_secret FROM accounts WHERE id=$1', [actor.id]);
    if (!account || !await passwordMatches(password, account.password_hash)) fail(401, 'invalid_credentials');
    if (account.mfa_secret) fail(409, 'mfa_already_enrolled');
    const secret = randomBytes(20);
    return { secret: base32(secret), enrollment: seal(Buffer.concat([Buffer.from(actor.sessionId), secret])) };
  }

  async activate(actor: Actor, payload: unknown) {
    await limit(this.db.pool, `mfa-activate:${actor.id}`, 8, 900);
    const input = parse(z.object({ code, enrollment: z.string().max(200) }), payload);
    let enrollment: Buffer;
    try { enrollment = unseal(input.enrollment); } catch { fail(400, 'invalid_code'); }
    if (enrollment.subarray(0, 36).toString() !== actor.sessionId) fail(400, 'invalid_code');
    const secret = enrollment.subarray(36);
    const counter = totpCounter(secret, input.code);
    if (counter === null) fail(400, 'invalid_code');
    await this.db.transaction(async tx => {
      const result = await tx.query(`UPDATE accounts SET mfa_secret=$2,mfa_counter=$3 WHERE id=$1
        AND mfa_secret IS NULL AND suspended_at IS NULL`, [actor.id, seal(secret), counter]);
      if (!result.rowCount) fail(409, 'mfa_already_enrolled');
      await tx.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND id<>$2 AND revoked_at IS NULL', [actor.id, actor.sessionId]);
      await tx.query('UPDATE sessions SET mfa_at=now() WHERE id=$1', [actor.sessionId]);
      await audit(tx, actor.id, 'mfa_enrolled', actor.id);
    });
    return { ok: true };
  }
}
