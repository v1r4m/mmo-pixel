import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { readConfig } from '../src/config.ts';
import { connect, type Database, migrateDatabase } from '../src/db/client.ts';

/** 시험마다 새 데이터베이스를 만들고 끝나면 지운다. 개발하던 자료는 건드리지 않는다 */
export async function freshDatabase(): Promise<Database & { url: string }> {
  const home = readConfig().databaseUrl;
  const name = `caravan_test_${randomBytes(6).toString('hex')}`;
  const admin = async (query: string): Promise<void> => {
    const client = new pg.Client({ connectionString: home, connectionTimeoutMillis: 3000 });
    try {
      await client.connect();
    } catch (cause) {
      throw new Error('시험할 DB에 이을 수 없다. `pnpm db:up`을 먼저 실행한다', { cause });
    }
    try {
      await client.query(query);
    } finally {
      await client.end();
    }
  };
  await admin(`create database ${name}`);
  const url = new URL(home);
  url.pathname = `/${name}`;
  await migrateDatabase(url.href);
  const { db, close } = connect(url.href);
  return {
    db,
    url: url.href,
    async close() {
      await close();
      await admin(`drop database ${name} with (force)`);
    },
  };
}
