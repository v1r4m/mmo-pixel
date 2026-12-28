import { MARKET } from '@caravan/content';
import { free, isLook } from '@caravan/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { characters } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive, characterOf } from '../src/services/characters.ts';
import { APART, openSpot } from '../src/systems/spot.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  database = await freshDatabase();
});
afterAll(() => database?.close());

test('처음 온 계정에 사람이 하나 생기고, 다시 와도 동시에 와도 같은 사람이다', async () => {
  const { token } = await createGuest(database.db);
  const all = await Promise.all(Array.from({ length: 8 }, () => arrive(database.db, token)));
  const [first] = all;
  if (!first?.ok) throw new Error('들어가지 못했다');
  expect(first.character.name).toMatch(/^\S+ \S+( \d+)?$/);
  expect(isLook(first.character.look)).toBe(true);
  for (const arrival of all) expect(arrival).toEqual(first);
  expect(await database.db.select().from(characters)).toHaveLength(1);
  expect(await arrive(database.db, 'nobody')).toEqual({ ok: false, reason: 'unknown' });
});

test('이름이 겹치면 다른 이름을 짓는다', async () => {
  const guests = await Promise.all([1, 2, 3].map(() => createGuest(database.db)));
  const names = await Promise.all(
    guests.map(async ({ accountId }) =>
      characterOf(database.db, accountId, (tries) => `같은 이름${tries || ''}`).then(({ name }) => name),
    ),
  );
  expect(new Set(names).size).toBe(3);
  expect(names).toContain('같은 이름');
});

test('마흔 명이 차례로 와도 겹치지 않고 발 디딜 수 있는 곳에 선다', () => {
  const people: { x: number; z: number }[] = [];
  for (let i = 0; i < 40; i++) people.push(openSpot(MARKET.street, MARKET.start, people));
  expect(people[0]).toEqual({ x: MARKET.start.x, z: MARKET.start.z });
  people.forEach((one, i) => {
    expect(free(MARKET.street, one.x, one.z)).toBe(true);
    for (const other of people.slice(0, i))
      expect(Math.hypot(one.x - other.x, one.z - other.z)).toBeGreaterThanOrEqual(APART);
  });
});
