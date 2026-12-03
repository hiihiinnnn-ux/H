import { existsSync } from 'node:fs';
import { createApi } from './app';

if (process.env.NODE_ENV !== 'production' && existsSync('../../.env')) process.loadEnvFile('../../.env');
if (process.env.NODE_ENV === 'production' &&
  Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64').length !== 32) {
  throw new Error('Production requires a 32-byte MFA_ENCRYPTION_KEY');
}
if (process.env.RENDER === 'true') {
  const websocket = URL.parse(process.env.PUBLIC_WS_URL ?? '');
  if (!websocket || websocket.protocol !== 'wss:' || websocket.pathname !== '/v1/locations/live' ||
      websocket.username || websocket.password || websocket.search || websocket.hash ||
      !process.env.DARB_GATEWAY_KEY || !process.env.WS_ALLOWED_ORIGINS) {
    throw new Error('Render requires a public WSS endpoint, a gateway key and allowed browser origins');
  }
}
const runtime = await createApi();
await runtime.app.listen(Number(process.env.PORT ?? 4000), process.env.HOST ?? '127.0.0.1');
let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    const timeout = setTimeout(() => process.exit(1), 15_000).unref();
    void runtime.close().then(() => clearTimeout(timeout), () => process.exit(1));
  });
}
