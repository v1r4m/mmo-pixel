import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { readConfig } from '../src/config.ts';
import { connect, type Database, migrateDatabase } from '../src/db/client.ts';

type TestDatabase = Database & { url: string };

async function admin(query: string): Promise<void> {
  const client = new pg.Client({
    connectionString: readConfig().databaseUrl,
    connectionTimeoutMillis: 3000,
  });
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
}

/** 시험마다 새 데이터베이스를 만들고 끝나면 지운다. 개발하던 자료는 건드리지 않는다 */
export async function freshDatabase(): Promise<TestDatabase> {
  const name = `caravan_test_${randomBytes(6).toString('hex')}`;
  await admin(`create database ${name}`);
  const url = new URL(readConfig().databaseUrl);
  url.pathname = `/${name}`;
  await migrateDatabase(url.href);
  return openDatabase(url.href);
}

/** 앞의 시험이 만든 것을 이어 쓴다. 닫으면 지운다 */
export function openDatabase(url: string): TestDatabase {
  const name = new URL(url).pathname.slice(1);
  if (!/^caravan_test_[0-9a-f]+$/.test(name)) throw new Error(`시험용 데이터베이스가 아니다: ${name}`);
  const { db, close } = connect(url);
  return {
    db,
    url,
    async close() {
      await close();
      await admin(`drop database ${name} with (force)`);
    },
  };
}
