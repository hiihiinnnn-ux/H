import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { ZodType } from 'zod';
import { one, type Sql } from '@darb/database';

export class Failure extends HttpException {
  constructor(status: number, code: string) { super({ code }, status); }
}
export function fail(status: number, code: string): never { throw new Failure(status, code); }
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) fail(400, 'invalid_input');
  return result.data;
}
export function required<T>(record: T | undefined, code = 'not_found'): T {
  if (!record) fail(404, code);
  return record;
}
export function databaseCode(error: unknown) {
  return typeof error === 'object' && error && 'code' in error ? error.code : undefined;
}
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');
export const bearer = (request: Request) => request.header('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];

export function clientIp(request: Request) {
  const secret = process.env.DARB_GATEWAY_KEY;
  const ip = request.header('x-darb-client-ip');
  const time = request.header('x-darb-assertion-time') ?? '';
  const signature = request.header('x-darb-assertion') ?? '';
  if (secret && ip && isIP(ip) && /^\d{13}$/.test(time) && Math.abs(Date.now()-Number(time)) <= 30_000 && /^[a-f0-9]{64}$/.test(signature)) {
    const expected = createHmac('sha256',secret).update(`${time}\n${request.method}\n${request.path}\n${ip}`).digest();
    if (timingSafeEqual(expected,Buffer.from(signature,'hex'))) return ip;
  }
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}

export async function limit(db: Sql, scope: string, maximum: number, windowSeconds: number) {
  const row = await one<{ hits: number }>(db, `INSERT INTO rate_counters (scope,bucket,hits)
    VALUES ($1, floor(extract(epoch FROM now()) / $2) * $2, 1)
    ON CONFLICT (scope,bucket) DO UPDATE SET hits = rate_counters.hits + 1 RETURNING hits`,
  [sha256(scope), windowSeconds]);
  if ((row?.hits ?? maximum + 1) > maximum) fail(429, 'rate_limited');
}

export async function audit(db: Sql, actor: string, action: string, resource?: string, reason?: string) {
  await db.query('INSERT INTO audit_logs (actor_id,action,resource_id,reason) VALUES ($1,$2,$3,$4)',
    [actor, action, resource ?? null, reason ?? null]);
}
