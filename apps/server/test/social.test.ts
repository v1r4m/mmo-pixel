import { afterAll, beforeAll, expect, test } from 'vitest';
import { reports } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive } from '../src/services/characters.ts';
import { fileReport, setBlocked } from '../src/services/social.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  database = await freshDatabase();
});
afterAll(() => database?.close());

const come = async () => {
  const { token } = await createGuest(database.db);
  const enter = async () => {
    const arrival = await arrive(database.db, token);
    if (!arrival.ok) throw new Error('들어가지 못했다');
    return arrival;
  };
  return { enter, id: (await enter()).character.id };
};

test('가린 사람은 다음에 들어올 때 함께 온다. 가린 쪽에게만', async () => {
  const [me, other] = [await come(), await come()];
  await Promise.all([1, 2, 3].map(() => setBlocked(database.db, me.id, other.id, true)));
  expect((await me.enter()).blocked).toEqual([other.id]);
  expect((await other.enter()).blocked).toEqual([]);
  await setBlocked(database.db, me.id, other.id, false);
  expect((await me.enter()).blocked).toEqual([]);
});

test('신고에는 직전의 말이 함께 남는다', async () => {
  const [me, other] = [await come(), await come()];
  const said = [{ at: '2026-12-28T00:00:00.000Z', text: '나쁜 말' }];
  await fileReport(database.db, {
    reporterId: me.id,
    targetId: other.id,
    zoneId: 'neon-shallows',
    reason: 'abuse',
    said,
  });
  const [row] = await database.db.select().from(reports);
  expect(row).toMatchObject({ reporterId: me.id, targetId: other.id, reason: 'abuse', said });
});
