import { existsSync } from 'node:fs';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { Database } from '@darb/database';
import { cleanup, materializeTrips } from './maintenance';

if (process.env.NODE_ENV !== 'production' && existsSync('../../.env')) process.loadEnvFile('../../.env');
if (process.env.NODE_ENV === 'production' && !process.env.REDIS_URL) throw new Error('Production worker requires REDIS_URL');
const redis = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
if (!['redis:', 'rediss:'].includes(redis.protocol)) throw new Error('Invalid REDIS_URL');
const connection: ConnectionOptions = {
  host: redis.hostname, port: Number(redis.port || '6379'), db: Number(redis.pathname.slice(1) || '0'),
  username: decodeURIComponent(redis.username) || undefined, password: decodeURIComponent(redis.password) || undefined,
  maxRetriesPerRequest: null, tls: redis.protocol === 'rediss:' ? {} : undefined,
};
const retention = Number(process.env.LOCATION_RETENTION_DAYS ?? 7);
if (!Number.isInteger(retention) || retention < 1 || retention > 90) throw new Error('Invalid GPS retention period');
const db = new Database();
const queue = new Queue('darb-maintenance', { connection: { ...connection, maxRetriesPerRequest: 1 } });

async function push() {
  if (!process.env.EXPO_PUSH_ACCESS_TOKEN) return;
  await db.transaction(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('darb_push_delivery'))");
    const result = await tx.query<{ id: string; token: string }>(`SELECT n.id,d.token FROM notifications n
      JOIN sessions s ON s.account_id=n.account_id AND s.revoked_at IS NULL AND s.expires_at>now()
      JOIN push_devices d ON d.session_id=s.id LEFT JOIN push_deliveries p ON (p.notification_id,p.token)=(n.id,d.token)
      JOIN accounts a ON a.id=s.account_id AND a.suspended_at IS NULL
      WHERE p.notification_id IS NULL AND n.created_at>now()-interval '24 hours' ORDER BY n.created_at,n.id LIMIT 50`);
    if (!result.rowCount) return;
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST', headers: { Authorization: 'Bearer ' + process.env.EXPO_PUSH_ACCESS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(result.rows.map(row => ({
        to: row.token, title: 'درب | DARB', body: 'عندك تحديث جديد على رحلتك.', channelId: 'trips', data: { notificationId: row.id },
      }))), signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Expo push request failed');
    const payload = await response.json() as { data?: Array<{ status: string; details?: { error?: string } }> };
    if (payload.data?.length !== result.rows.length) throw new Error('Invalid Expo push response');
    for (let index = 0; index < result.rows.length; index++) {
      const row = result.rows[index]!;
      const outcome = payload.data[index];
      if (outcome?.status === 'ok') {
        await tx.query('INSERT INTO push_deliveries (notification_id,token) VALUES ($1,$2) ON CONFLICT DO NOTHING', [row.id, row.token]);
      } else if (outcome?.details?.error === 'DeviceNotRegistered') {
        await tx.query('DELETE FROM push_devices WHERE token=$1', [row.token]);
      }
    }
  });
}

const tasks = { cleanup: () => cleanup(db,retention), recurring: () => materializeTrips(db), push } as const;
const worker = new Worker<unknown, void, keyof typeof tasks>('darb-maintenance',
  async job => { await tasks[job.name](); }, { connection, concurrency: 2 });
worker.on('error', () => console.error('Worker connection failed'));
worker.on('failed', job => console.error(`Worker job failed: ${job?.name ?? 'unknown'}`));
queue.on('error', () => console.error('Scheduler connection failed'));
for (const [name, interval] of [['cleanup',30_000],['recurring',300_000],['push',30_000]] as const) {
  await queue.upsertJobScheduler(name, { every: interval }, { name, opts: {
    attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 50, removeOnFail: 100,
  } });
}
console.log('DARB maintenance worker started');
let closing = false;
for (const signal of ['SIGINT','SIGTERM'] as const) process.on(signal, () => {
  if (closing) return;
  closing = true;
  const timeout = setTimeout(() => process.exit(1), 15_000).unref();
  void Promise.all([worker.close(),queue.close()]).then(() => db.close()).then(() => clearTimeout(timeout), () => process.exit(1));
});
