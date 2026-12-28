import type { Paint } from '@caravan/shared';
import { FIRST_EXTERIORS, FIRST_PAINTS } from '@caravan/shared';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { campers, characters } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive } from '../src/services/characters.ts';
import { outsideOf } from '../src/services/home.ts';
import { claimLease, depart, savePlace, setCamper } from '../src/services/leases.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  database = await freshDatabase();
});
afterAll(() => database?.close());

const someone = async (): Promise<string> => {
  const arrival = await arrive(database.db, (await createGuest(database.db)).token);
  if (!arrival.ok) throw new Error('들어가지 못했다');
  return arrival.character.id;
};
const row = async (id: string) =>
  (await database.db.select().from(characters).where(eq(characters.id, id)))[0];
const at = (x: number) => ({ zoneId: 'neon-shallows', x, z: 2 });

test('권한을 빼앗기면 더는 쓰지 못한다', async () => {
  const [id, other] = [await someone(), await someone()];
  const old = await claimLease(database.db, id, 'old');
  expect(await savePlace(database.db, id, old.epoch, at(5))).toBe(true);
  const next = await claimLease(database.db, id, 'new');
  expect(next).toEqual({ epoch: old.epoch + 1, ...at(5) });
  expect(await savePlace(database.db, id, old.epoch, at(9))).toBe(false);
  expect(await savePlace(database.db, id, old.epoch, at(9), true)).toBe(false);
  expect(await row(id)).toMatchObject({ x: 5, leaseOwner: 'new' });
  expect((await row(other))?.x).not.toBe(5);
});

test('나가면 권한을 내려놓는다', async () => {
  const id = await someone();
  const { epoch } = await claimLease(database.db, id, 'room');
  expect(await savePlace(database.db, id, epoch, at(3), true)).toBe(true);
  expect(await row(id)).toMatchObject({ x: 3, leaseOwner: null, leaseEpoch: epoch });
});

test('여럿이 한꺼번에 가져가도 마지막 하나만 쓸 수 있다', async () => {
  const id = await someone();
  const leases = await Promise.all([1, 2, 3, 4, 5].map((n) => claimLease(database.db, id, `${n}`)));
  expect(new Set(leases.map(({ epoch }) => epoch)).size).toBe(5);
  const wrote = await Promise.all(leases.map(({ epoch }) => savePlace(database.db, id, epoch, at(epoch))));
  expect(wrote.filter(Boolean)).toHaveLength(1);
  expect((await row(id))?.x).toBe(Math.max(...leases.map(({ epoch }) => epoch)));
});

test('칠은 권한을 가진 쪽만 바꾸고, 칠한 적 없는 옛 차는 처음 칠을 한 번만 받는다', async () => {
  const { token } = await createGuest(database.db);
  const enter = async () => {
    const arrival = await arrive(database.db, token);
    if (!arrival.ok) throw new Error('들어가지 못했다');
    return { characterId: arrival.character.id, camperId: arrival.camper.id };
  };
  const me = await enter();
  const { epoch } = await claimLease(database.db, me.characterId, 'room');
  const paint: Paint = { colors: [4, 5, 6], decals: [7, 8] };
  expect(await setCamper(database.db, { ...me, epoch: epoch - 1 }, { paint })).toBe(false);
  expect(FIRST_PAINTS).toContainEqual((await outsideOf(database.db, me.camperId)).paint);
  expect(await setCamper(database.db, { ...me, epoch }, { paint })).toBe(true);
  await enter();
  expect((await outsideOf(database.db, me.camperId)).paint).toEqual(paint);

  // 도색이 생기기 전에 만든 차
  await database.db.update(campers).set({ paint: {} }).where(eq(campers.id, me.camperId));
  await enter();
  const given = (await outsideOf(database.db, me.camperId)).paint;
  const [stored] = await database.db.select().from(campers).where(eq(campers.id, me.camperId));
  expect(stored?.paint).toEqual(given);
  expect(FIRST_PAINTS).toContainEqual(given);
  await Promise.all(Array.from({ length: 6 }, enter));
  expect((await outsideOf(database.db, me.camperId)).paint).toEqual(given);

  // 바깥 꾸밈도 같다. 한쪽만 비어 있으면 그쪽만 채운다
  const outside = await outsideOf(database.db, me.camperId);
  expect(FIRST_EXTERIORS).toContainEqual(outside.exterior);
  const [plain] = FIRST_EXTERIORS;
  if (!plain) throw new Error('처음 꾸밈이 없다');
  const exterior = { ...plain, lights: 3 };
  expect(await setCamper(database.db, { ...me, epoch: epoch - 1 }, { exterior })).toBe(false);
  expect(await setCamper(database.db, { ...me, epoch }, { exterior })).toBe(true);
  await database.db.update(campers).set({ paint: {} }).where(eq(campers.id, me.camperId));
  await enter();
  expect((await outsideOf(database.db, me.camperId)).exterior).toEqual(exterior);
  await database.db.update(campers).set({ exterior: {}, paint }).where(eq(campers.id, me.camperId));
  await enter();
  const filled = await outsideOf(database.db, me.camperId);
  expect(filled.paint).toEqual(paint);
  expect(FIRST_EXTERIORS).toContainEqual(filled.exterior);
});

test('함께 떠나는 사람은 모두 옮겨지거나 아무도 옮겨지지 않는다', async () => {
  const ids = await Promise.all([1, 2, 3].map(someone));
  const riders = await Promise.all(
    ids.map(async (id) => ({ id, epoch: (await claimLease(database.db, id, 'zone')).epoch })),
  );
  const there = { zoneId: 'salt-highway', x: 7, z: 1 };
  const statuses = async () => (await Promise.all(ids.map(row))).map((one) => [one?.zoneId, one?.status]);
  const [first, ...rest] = riders;
  if (!first) throw new Error('사람이 없다');
  // 한 사람이 다른 곳에서 들어왔다
  const stale = [{ ...first, epoch: first.epoch - 1 }, ...rest];
  expect(await depart(database.db, stale, 'road', there)).toBe(false);
  expect(await depart(database.db, [], 'road', there)).toBe(false);
  expect(await statuses()).toEqual(ids.map(() => ['neon-shallows', 'settled']));
  // 두 번 겹쳐 보내도 한 번만 떠난다
  const both = await Promise.all([1, 2].map(() => depart(database.db, riders, 'road', there)));
  expect(both.filter(Boolean)).toHaveLength(1);
  expect(await statuses()).toEqual(ids.map(() => ['salt-highway', 'traveling']));
  expect(await savePlace(database.db, first.id, first.epoch, at(1))).toBe(false);
  // 길 위의 방이 가져가면 여행이 이어지고, 지역의 방이 가져가면 끝난다
  expect(await claimLease(database.db, first.id, 'road', true)).toMatchObject(there);
  expect(await row(first.id)).toMatchObject({ status: 'traveling', leaseOwner: 'road' });
  await claimLease(database.db, first.id, 'next');
  expect(await row(first.id)).toMatchObject({ status: 'settled', leaseOwner: 'next' });
  const vans = await database.db.select().from(campers).where(inArray(campers.characterId, ids));
  expect(vans.map(({ zoneId }) => zoneId)).toEqual(ids.map(() => 'salt-highway'));
  expect(vans.filter(({ status }) => status === 'settled').map((one) => one.characterId)).toEqual([first.id]);
});
