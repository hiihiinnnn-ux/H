import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { Credentials } from '@darb/shared';

const surfaceRoutes = {
  web: new Set(['auth','stops','trips','bookings','groups','notifications','operator']),
  operator: new Set(['auth','operator']),
  admin: new Set(['auth','admin']),
};

export async function proxy(request: Request, path: string[], surface: keyof typeof surfaceRoutes) {
  const source = new URL(request.url);
  const method = request.method;
  const endpoint = path.join('/');
  const responseHeaders = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
  const error = (status: number, code: string) => Response.json({ code }, { status, headers: responseHeaders });
  if (!path[0] || !surfaceRoutes[surface].has(path[0]) || path.some(part => !/^[a-zA-Z0-9_-]+$/.test(part))) return error(404, 'not_found');
  if (surface === 'web' && path[0] === 'operator' && path[1] !== 'invitations') return error(404, 'not_found');
  const host = request.headers.get('host') ?? '';
  const platformHosts = [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
  const declaredOrigin = URL.parse(process.env.APP_ORIGIN ?? '');
  const hostedProduction = process.env.VERCEL_ENV === 'production';
  if (hostedProduction && (!declaredOrigin || declaredOrigin.protocol !== 'https:' ||
      declaredOrigin.origin !== process.env.APP_ORIGIN || host !== declaredOrigin.host)) return error(503, 'api_unavailable');
  const origin = declaredOrigin?.origin ??
    (host && platformHosts.includes(host) ? `https://${host}`
      : /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) && !process.env.VERCEL ? `http://${host}` : source.origin);
  if (method !== 'GET' && request.headers.get('origin') !== origin) return error(403, 'origin_mismatch');
  const production = new URL(origin).protocol === 'https:';
  const cookieName = production ? '__Host-darb-session' : 'darb-local-session';
  const cookies = request.headers.get('cookie') ?? '';
  const token = cookies.match(new RegExp(`(?:^|;\\s*)${cookieName}=([A-Za-z0-9_-]{43})(?:;|$)`))?.[1];
  const backend = process.env.API_INTERNAL_URL ?? (process.env.VERCEL ? undefined : 'http://127.0.0.1:4000/v1/');
  if (!backend) return error(503, 'api_unavailable');
  const base = URL.parse(backend.endsWith('/') ? backend : `${backend}/`);
  if (!base || (hostedProduction && (base.protocol !== 'https:' || base.pathname !== '/v1/' ||
      base.username || base.password || base.search || base.hash || !process.env.DARB_GATEWAY_KEY))) return error(503, 'api_unavailable');
  const upstream = new URL(endpoint, base);
  upstream.search = source.search;
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const gatewayKey = process.env.DARB_GATEWAY_KEY;
  const ip = process.env.VERCEL ? request.headers.get('x-vercel-forwarded-for')?.trim() : undefined;
  if (gatewayKey && ip && isIP(ip)) {
    const time = String(Date.now());
    headers.set('X-Darb-Client-IP',ip);
    headers.set('X-Darb-Assertion-Time',time);
    headers.set('X-Darb-Assertion',createHmac('sha256',gatewayKey).update(`${time}\n${method}\n${upstream.pathname}\n${ip}`).digest('hex'));
  }
  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    const size = endpoint.endsWith('/documents') ? 7_100_000 : 98_304;
    if (Number(request.headers.get('content-length') ?? 0) > size) return error(413, 'file_too_large');
    const incoming = await request.text();
    if (incoming.length > size) return error(413, 'file_too_large');
    if (incoming && !request.headers.get('content-type')?.startsWith('application/json')) return error(415, 'invalid_input');
    if (incoming) { body = incoming; headers.set('Content-Type', 'application/json'); }
  }
  try {
    const response = await fetch(upstream, { method, headers, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) });
    const data = await response.json();
    const outgoing = new Headers(responseHeaders);
    const cookie = (value: string, age: number) =>
      `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${production ? '; Secure' : ''}`;
    if (response.ok && ['auth/login','auth/register'].includes(endpoint)) {
      const credentials = data as Credentials;
      if (!/^[A-Za-z0-9_-]{43}$/.test(credentials.token)) return error(502, 'api_unavailable');
      outgoing.set('Set-Cookie', cookie(credentials.token, Math.max(0, Math.floor((Date.parse(credentials.expiresAt) - Date.now()) / 1000))));
      return Response.json(credentials.actor, { status: response.status, headers: outgoing });
    }
    if (endpoint === 'auth/logout' && (response.ok || response.status === 401)) outgoing.set('Set-Cookie', cookie('', 0));
    return Response.json(data, { status: response.status, headers: outgoing });
  } catch { return error(502, 'api_unavailable'); }
}
