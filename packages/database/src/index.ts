import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

export type Sql = Pick<PoolClient, 'query'>;

export class Database {
  readonly pool: Pool;
  readonly prisma: PrismaClient;

  constructor(connectionString = process.env.DATABASE_URL) {
    if (!connectionString) throw new Error('DATABASE_URL is required');
    const max = Number(process.env.DATABASE_POOL_MAX ?? 12);
    if (!Number.isInteger(max) || max < 1 || max > 12) throw new Error('DATABASE_POOL_MAX must be between 1 and 12');
    this.pool = new Pool({ connectionString, max, connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000, idle_in_transaction_session_timeout: 15_000 });
    this.prisma = new PrismaClient({ adapter: new PrismaPg(this.pool) });
    this.pool.on('error', () => console.error('Idle PostgreSQL connection failed'));
  }

  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.prisma.$disconnect();
    await this.pool.end();
  }
}

export async function one<T extends QueryResultRow>(db: Sql, sql: string, args: unknown[] = []) {
  return (await db.query<T>(sql, args)).rows[0];
}
