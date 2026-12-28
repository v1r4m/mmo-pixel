import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { itemLedger, itemStacks } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive } from '../src/services/characters.ts';
import type { Actor, Line } from '../src/services/items.ts';
import { applyItems, audit, boxOf, holdingsOf, share, stow } from '../src/services/items.ts';
import { claimLease } from '../src/services/leases.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  database = await freshDatabase();
});
afterAll(() => database?.close());
afterEach(async () => {
  // 무슨 일을 했든 장부의 합은 가진 것과 같다
  expect(await audit(database.db)).toEqual([]);
});

const someone = async (): Promise<Actor> => {
  const arrival = await arrive(database.db, (await createGuest(database.db)).token);
  if (!arrival.ok) throw new Error('들어가지 못했다');
  const characterId = arrival.character.id;
  const { epoch } = await claimLease(database.db, characterId, 'room');
  return { characterId, camperId: arrival.camper.id, epoch };
};
const inBag = ({ characterId }: Actor, delta: number, itemId: Line['itemId'] = 'lamp'): Line => ({
  ownerKind: 'bag',
  ownerId: characterId,
  itemId,
  delta,
});
const give = (who: Actor, lines: readonly Line[], opId: string = randomUUID()) =>
  applyItems(database.db, { opId, characterId: who.characterId, epoch: who.epoch, reason: 'grant', lines });
const lamps = async (who: Actor) => {
  const { bag, storage } = await holdingsOf(database.db, who);
  const of = (held: typeof bag) => held.find(({ item }) => item === 'lamp')?.qty ?? 0;
  return [of(bag), of(storage)];
};
const linesOf = (opId: string) => database.db.$count(itemLedger, eq(itemLedger.opId, opId));
const times = <T>(count: number, act: (i: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, i) => act(i)));

test('같은 요청을 100번 한꺼번에 보내도 한 번만 반영된다', async () => {
  const me = await someone();
  await give(me, [inBag(me, 100)]);
  const opId = randomUUID();
  const done = await times(100, () => stow(database.db, me, { opId, item: 'lamp', qty: 1, to: 'storage' }));
  expect(done.every(({ ok }) => ok)).toBe(true);
  expect(done.filter((one) => one.ok && !one.repeated)).toHaveLength(1);
  expect(await lamps(me)).toEqual([99, 1]);
  expect(await linesOf(opId)).toBe(2);
});

test('가진 것보다 많이 한꺼번에 꺼내도 있는 만큼만 나간다', async () => {
  const me = await someone();
  await give(me, [inBag(me, 30)]);
  const done = await times(100, () =>
    stow(database.db, me, { opId: randomUUID(), item: 'lamp', qty: 1, to: 'storage' }),
  );
  expect(done.filter(({ ok }) => ok)).toHaveLength(30);
  expect(done.filter((one) => !one.ok && one.reason === 'short')).toHaveLength(70);
  expect(await lamps(me)).toEqual([0, 30]);
  expect((await holdingsOf(database.db, me)).bag).toEqual([]);
});

test('나눔 상자의 마지막 하나를 여럿이 한꺼번에 집어도 한 사람만 갖는다', async () => {
  const people = await times(8, someone);
  const [owner] = people as [Actor];
  const box = owner.camperId;
  const move = (who: Actor, to: 'bag' | 'box', opId: string = randomUUID()) =>
    share(database.db, who, { opId, item: 'lamp', qty: 1, to, box });
  await give(owner, [inBag(owner, 20)]);
  for (let round = 0; round < 20; round++) {
    expect((await move(owner, 'box')).ok).toBe(true);
    const done = await Promise.all(people.map((who) => move(who, 'bag')));
    expect(done.filter(({ ok }) => ok)).toHaveLength(1);
    expect(done.filter((one) => !one.ok && one.reason === 'short')).toHaveLength(7);
    expect(await boxOf(database.db, box)).toEqual([]);
  }
  const held = await Promise.all(people.map(async (who) => (await lamps(who))[0] ?? 0));
  expect(held.reduce((a, b) => a + b)).toBe(20);
  // 여럿이 넣고 꺼내기를 뒤섞어도 멈추지 않고, 같은 번호는 한 번이다
  await Promise.all(people.map((who) => give(who, [inBag(who, 5)])));
  const opId = randomUUID();
  await times(10, () => move(owner, 'box', opId));
  expect(await boxOf(database.db, box)).toEqual([{ item: 'lamp', qty: 1 }]);
  await times(80, (i) => move(people[i % 8] as Actor, i % 3 ? 'box' : 'bag'));
  const left = await Promise.all(people.map(async (who) => (await lamps(who))[0] ?? 0));
  const [stack] = await boxOf(database.db, box);
  expect(left.reduce((a, b) => a + b) + (stack?.qty ?? 0)).toBe(60);
});

test('모자라면 앞에서 바꾼 것도 되돌리고, 채운 뒤에는 같은 번호로 다시 된다', async () => {
  const me = await someone();
  const opId = randomUUID();
  const lines = [inBag(me, 5, 'bed'), inBag(me, -1)];
  expect(await give(me, lines, opId)).toEqual({ ok: false, reason: 'short' });
  expect((await holdingsOf(database.db, me)).bag).toEqual([]);
  expect(await linesOf(opId)).toBe(0);
  await give(me, [inBag(me, 1)]);
  expect(await give(me, lines, opId)).toEqual({ ok: true, repeated: false });
  expect((await holdingsOf(database.db, me)).bag).toEqual([{ item: 'bed', qty: 5 }]);
});

test('쓰인 번호로 다른 부탁을 할 수 없다', async () => {
  const [me, other] = [await someone(), await someone()];
  const opId = randomUUID();
  await give(me, [inBag(me, 1)], opId);
  const bad = { ok: false, reason: 'bad' };
  expect(await give(me, [inBag(me, 2)], opId)).toEqual(bad);
  expect(await give(other, [inBag(other, 1)], opId)).toEqual(bad);
  // 앞의 것을 품은 더 긴 부탁
  expect(await give(me, [inBag(me, 1), inBag(me, 7, 'bed')], opId)).toEqual(bad);
  expect(await give(me, [inBag(me, 1)], opId)).toEqual({ ok: true, repeated: true });
  expect((await holdingsOf(database.db, me)).bag).toEqual([{ item: 'lamp', qty: 1 }]);
  expect((await holdingsOf(database.db, other)).bag).toEqual([]);
});

test('권한을 잃은 방은 바꾸지 못한다', async () => {
  const old = await someone();
  await give(old, [inBag(old, 3)]);
  const { epoch } = await claimLease(database.db, old.characterId, 'next');
  const move = { opId: randomUUID(), item: 'lamp', qty: 1, to: 'storage' } as const;
  expect(await stow(database.db, old, move)).toEqual({ ok: false, reason: 'lost' });
  expect(await lamps(old)).toEqual([3, 0]);
  // 답을 듣지 못하고 옮겨 간 방에서 같은 번호로 다시 부탁한다
  expect(await stow(database.db, { ...old, epoch }, move)).toEqual({ ok: true, repeated: false });
});

test('옮기는 도중에는 권한을 빼앗기지 않는다', async () => {
  const me = await someone();
  await give(me, [inBag(me, 2)]);
  const order: string[] = [];
  const move = { opId: randomUUID(), item: 'lamp', qty: 1, to: 'storage' } as const;
  const wait = () => new Promise((done) => setTimeout(done, 100));
  // 물건을 붙들어, 권한을 확인한 뒤 아직 끝나지 않은 틈을 만든다
  const waiting = await database.db.transaction(async (tx) => {
    await tx.select().from(itemStacks).where(eq(itemStacks.ownerId, me.characterId)).for('update');
    const stowing = stow(database.db, me, move).then(({ ok }) => order.push(`옮김 ${ok}`));
    await wait();
    const claiming = claimLease(database.db, me.characterId, 'next').then(() => order.push('빼앗음'));
    await wait();
    expect(order).toEqual([]);
    return [stowing, claiming];
  });
  await Promise.all(waiting);
  expect(order).toEqual(['옮김 true', '빼앗음']);
});

test('두 사람이 서로의 것을 엇갈려 바꿔도 멈추지 않고 합이 그대로다', async () => {
  const [a, b] = [await someone(), await someone()];
  await give(a, [inBag(a, 50)]);
  await give(b, [inBag(b, 50)]);
  const swap = (from: Actor, to: Actor) => give(from, [inBag(from, -1), inBag(to, 1)]);
  const done = await times(80, (i) => (i % 2 ? swap(a, b) : swap(b, a)));
  expect(done.every(({ ok }) => ok)).toBe(true);
  expect([(await lamps(a))[0], (await lamps(b))[0]]).toEqual([50, 50]);
});

test('장부에 없는 물건이 생기면 대조에 걸린다', async () => {
  const me = await someone();
  await give(me, [inBag(me, 1)]);
  const mine = eq(itemStacks.ownerId, me.characterId);
  await database.db.update(itemStacks).set({ qty: 2 }).where(mine);
  expect(await audit(database.db)).toEqual([
    { owner: `bag ${me.characterId}`, item: 'lamp', held: 2, written: 1 },
  ]);
  await database.db.delete(itemStacks).where(mine);
  expect(await audit(database.db)).toMatchObject([{ held: 0, written: 1 }]);
  await give(me, [inBag(me, 1)]);
  expect(await audit(database.db)).toMatchObject([{ held: 1, written: 2 }]);
  await database.db.update(itemStacks).set({ qty: 2 }).where(mine);
});

test('0이나 소수는 받지 않는다', async () => {
  const me = await someone();
  for (const delta of [0, 0.5, Number.NaN]) await expect(give(me, [inBag(me, delta)])).rejects.toThrow();
  await expect(give(me, [])).rejects.toThrow();
});
