import { Database } from '@darb/database';
import { seedBabil } from './babil-seed';

const connection = process.env.DARB_BABIL_DATABASE_URL;
const target = URL.parse(connection ?? '');
if (!target || !['postgresql:', 'postgres:'].includes(target.protocol) || !process.env.DARB_BABIL_DATABASE_HOST ||
    !process.env.DARB_BABIL_DATABASE_NAME || target.hostname !== process.env.DARB_BABIL_DATABASE_HOST ||
    target.pathname !== `/${process.env.DARB_BABIL_DATABASE_NAME}` || target.hostname.includes('-pooler')) {
  throw new Error('Set the dedicated direct academic database URL, expected hostname and database name');
}

const db = new Database(connection);
try {
  const day = await seedBabil(db, {
    owner: process.env.DARB_BABIL_OWNER_PASSWORD ?? '', driver: process.env.DARB_BABIL_DRIVER_PASSWORD ?? '',
    passenger: process.env.DARB_BABIL_PASSENGER_PASSWORD ?? '',
  });
  console.log(`Babil academic pilot available on ${day} at 07:30 Asia/Baghdad.`);
} catch {
  console.error('The Babil seed was rolled back. Verify the database target, geography, synthetic credentials and existing pilot records.');
  process.exitCode = 1;
} finally {
  await db.close();
}
