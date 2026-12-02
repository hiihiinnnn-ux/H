import { existsSync } from 'node:fs';
import { createApi } from './app';

if (process.env.NODE_ENV !== 'production' && existsSync('../../.env')) process.loadEnvFile('../../.env');
if (process.env.NODE_ENV === 'production' &&
  Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64').length !== 32) {
  throw new Error('Production requires a 32-byte MFA_ENCRYPTION_KEY');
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
