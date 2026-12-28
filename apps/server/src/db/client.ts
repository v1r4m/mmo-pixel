import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;

export interface Database {
  readonly db: Db;
  close(): Promise<void>;
}

export function connect(url: string): Database {
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5000 });
  // 쉬던 연결이 끊겨도 서버는 산다. 다음 질의가 새로 잇는다
  pool.on('error', (error) => console.error('DB 연결이 끊겼다:', error.message));
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

const MIGRATIONS = fileURLToPath(new URL('./migrations', import.meta.url));
/** 임의로 고른 잠금 번호 */
const MIGRATION_LOCK = 72_616_001;

/** 두 프로세스가 함께 켜져도 한 번에 하나만 옮긴다. drizzle은 잠그지 않는다 */
export async function migrateDatabase(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  } finally {
    // 연결을 닫으면 잠금도 풀린다
    await client.end();
  }
}
