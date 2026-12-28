import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readConfig } from '../src/config.ts';
import { migrateDatabase } from '../src/db/client.ts';
import { accounts, campers, characters } from '../src/db/schema.ts';
import { createApp } from '../src/http/app.ts';
import { authenticate, createGuest, recover } from '../src/services/auth.ts';
import { newRecoveryCode, tidyRecoveryCode } from '../src/services/secrets.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
let server: Server;
let base: string;

beforeAll(async () => {
  database = await freshDatabase();
  server = createServer(createApp(database.db));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server?.closeAllConnections();
  server?.close();
  await database?.close();
});

const post = (path: string, body?: string) =>
  fetch(base + path, { method: 'POST', ...(body !== undefined && { body }) });

describe('복구 코드', () => {
  it('손으로 옮겨 적은 코드를 받아 준다', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
    const plain = code.replaceAll('-', '');
    expect(tidyRecoveryCode(` ${code.toLowerCase().replaceAll('-', ' ')} `)).toBe(plain);
    expect(tidyRecoveryCode(code.replaceAll('0', 'o').replaceAll('1', 'l'))).toBe(plain);
  });

  it('코드일 수 없는 것은 거른다', () => {
    for (const typed of ['', '-', 'ABCDE', `${newRecoveryCode()}A`, 'UUUUU-UUUUU-UUUUU-UUUUU'])
      expect(tidyRecoveryCode(typed)).toBeNull();
  });
});

describe('게스트 계정', () => {
  it('토큰으로 들어오고, 모르는 토큰은 막는다', async () => {
    const guest = await createGuest(database.db);
    expect(await authenticate(database.db, guest.token)).toEqual({ ok: true, accountId: guest.accountId });
    expect(await authenticate(database.db, `${guest.token}x`)).toEqual({ ok: false, reason: 'unknown' });
  });

  it('토큰과 복구 코드의 원문은 DB에 없다', async () => {
    const guest = await createGuest(database.db);
    const [row] = await database.db.select().from(accounts).where(eq(accounts.id, guest.accountId));
    const stored = JSON.stringify(row);
    expect(stored).not.toContain(guest.token);
    expect(stored).not.toContain(guest.recoveryCode);
    expect(stored).not.toContain(guest.recoveryCode.replaceAll('-', ''));
  });

  it('복구하면 같은 계정의 새 토큰을 받고 옛 토큰은 못 쓴다. 코드는 다시 쓸 수 있다', async () => {
    const guest = await createGuest(database.db);
    const first = await recover(database.db, guest.recoveryCode.toLowerCase());
    if (!first.ok) throw new Error('복구하지 못했다');
    expect(first.accountId).toBe(guest.accountId);
    expect((await authenticate(database.db, guest.token)).ok).toBe(false);
    expect((await authenticate(database.db, first.token)).ok).toBe(true);
    expect((await recover(database.db, guest.recoveryCode)).ok).toBe(true);
  });

  it('동시에 복구해도 마지막 토큰 하나만 산다', async () => {
    const guest = await createGuest(database.db);
    const all = await Promise.all(Array.from({ length: 8 }, () => recover(database.db, guest.recoveryCode)));
    const alive = await Promise.all(
      all.map(async (r) => r.ok && (await authenticate(database.db, r.token)).ok),
    );
    expect(all.every((r) => r.ok)).toBe(true);
    expect(alive.filter(Boolean)).toHaveLength(1);
  });

  it('막힌 계정은 토큰으로도 복구 코드로도 못 들어온다', async () => {
    const guest = await createGuest(database.db);
    await database.db.update(accounts).set({ bannedAt: new Date() }).where(eq(accounts.id, guest.accountId));
    expect(await authenticate(database.db, guest.token)).toEqual({ ok: false, reason: 'banned' });
    expect(await recover(database.db, guest.recoveryCode)).toEqual({ ok: false, reason: 'banned' });
  });
});

describe('HTTP', () => {
  it('게스트를 발급하고 복구한다. 답은 저장되지 않게 한다', async () => {
    const made = await post('/auth/guest');
    expect(made.status).toBe(201);
    expect(made.headers.get('cache-control')).toBe('no-store');
    const guest = (await made.json()) as { accountId: string; recoveryCode: string };
    const back = await post('/auth/recover', JSON.stringify({ code: guest.recoveryCode }));
    expect(back.status).toBe(200);
    expect(await back.json()).toMatchObject({ accountId: guest.accountId, token: expect.any(String) });
  });

  it('잘못된 요청을 알맞은 답으로 돌려보낸다', async () => {
    expect((await post('/auth/recover', JSON.stringify({ code: newRecoveryCode() }))).status).toBe(401);
    for (const body of ['', '{', 'null', '{"code":1}'])
      expect((await post('/auth/recover', body)).status).toBe(400);
    expect((await post('/auth/recover', 'x'.repeat(5000))).status).toBe(413);
    expect((await fetch(`${base}/auth/guest`)).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});

describe('스키마', () => {
  it('마이그레이션을 여럿이 다시 돌려도 그대로다', async () => {
    const count = async () =>
      (await database.db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)).rows[0]
        ?.n;
    const before = await count();
    await Promise.all([1, 2, 3].map(() => migrateDatabase(database.url)));
    expect(await count()).toBe(before);
  });

  it('빈 DB에 여럿이 함께 옮겨도 된다', async () => {
    await database.db.execute(sql`drop schema public cascade`);
    await database.db.execute(sql`drop schema drizzle cascade`);
    await database.db.execute(sql`create schema public`);
    await Promise.all([1, 2, 3].map(() => migrateDatabase(database.url)));
    expect((await createGuest(database.db)).accountId).toBeTruthy();
  });

  it('계정마다 인물 하나, 인물마다 차 하나, 이름은 대소문자를 가리지 않고 하나다', async () => {
    const { db } = database;
    const [a, b] = [await createGuest(db), await createGuest(db)];
    const look = { build: 0, hair: 0, outfit: 0, colors: [0, 0, 0, 0, 0] } as const;
    const person = (accountId: string, name: string) =>
      db
        .insert(characters)
        .values({ accountId, name, look, zoneId: 'neon-shallows', x: 0, z: 0 })
        .returning();
    const [made] = await person(a.accountId, 'Moth');
    if (!made) throw new Error('인물이 없다');
    expect(made).toMatchObject({ look, status: 'settled', leaseEpoch: 0, leaseOwner: null });
    await expect(person(a.accountId, 'other')).rejects.toMatchObject({
      cause: { constraint: 'characters_account_id_unique' },
    });
    await expect(person(b.accountId, 'moth')).rejects.toMatchObject({
      cause: { constraint: 'characters_name_unique' },
    });
    const camper = { characterId: made.id, zoneId: 'neon-shallows' };
    await db.insert(campers).values(camper);
    await expect(db.insert(campers).values(camper)).rejects.toMatchObject({
      cause: { constraint: 'campers_character_id_unique' },
    });
    await expect(db.execute(sql`update campers set access = 'everyone'`)).rejects.toMatchObject({
      cause: { constraint: 'campers_access' },
    });
  });
});

it('배포에서는 DB 주소를 꼭 정해야 한다', () => {
  expect(() => readConfig({ NODE_ENV: 'production' })).toThrow();
  expect(readConfig({}).databaseUrl).toContain('127.0.0.1');
});
