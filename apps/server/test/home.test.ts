import { randomUUID } from 'node:crypto';
import type { FurnitureKind, Piece } from '@caravan/shared';
import { FIRST_HOME, FURNITURE, spots, trouble } from '@caravan/shared';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { furniture, itemLedger } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive } from '../src/services/characters.ts';
import type { Arranging } from '../src/services/home.ts';
import { arrange, layoutOf } from '../src/services/home.ts';
import type { Actor } from '../src/services/items.ts';
import { applyItems, audit, holdingsOf } from '../src/services/items.ts';
import { claimLease } from '../src/services/leases.ts';
import { freshDatabase } from './database.ts';

let database: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  database = await freshDatabase();
});
afterAll(() => database?.close());
afterEach(async () => {
  expect(await audit(database.db)).toEqual([]);
});

const someone = async (): Promise<Actor & { token: string }> => {
  const { token } = await createGuest(database.db);
  const arrival = await arrive(database.db, token);
  if (!arrival.ok) throw new Error('들어가지 못했다');
  const characterId = arrival.character.id;
  const { epoch } = await claimLease(database.db, characterId, 'room');
  return { characterId, camperId: arrival.camper.id, epoch, token };
};
const home = (who: Actor) => layoutOf(database.db, who.camperId);
const find = async (who: Actor, kind: FurnitureKind): Promise<Piece> => {
  const piece = (await home(who)).find((one) => one.kind === kind);
  if (!piece) throw new Error(`${kind}이 없다`);
  return piece;
};
const act = (who: Actor, what: Arranging) => arrange(database.db, who, what);
const remove = async (who: Actor, kind: FurnitureKind, opId: string = randomUUID()) =>
  act(who, { act: 'remove', opId, id: (await find(who, kind)).id });
const stored = async (who: Actor) =>
  Object.fromEntries((await holdingsOf(database.db, who)).storage.map(({ item, qty }) => [item, qty]));

test('새 차에는 처음 가구가 놓여 있고, 몇 번을 들어와도 한 번만 받는다', async () => {
  const { token } = await createGuest(database.db);
  await Promise.all(Array.from({ length: 10 }, () => arrive(database.db, token)));
  const arrival = await arrive(database.db, token);
  if (!arrival.ok) throw new Error('들어가지 못했다');
  const layout = await layoutOf(database.db, arrival.camper.id);
  expect(layout.map(({ kind, column, row }) => ({ kind, column, row }))).toEqual(FIRST_HOME);
});

test('모두 치워도 다시 주지 않고, 치운 것은 창고에 있다', async () => {
  const me = await someone();
  for (let left = await home(me); left[0]; left = await home(me))
    expect(await act(me, { act: 'remove', opId: randomUUID(), id: left[0].id })).toMatchObject({ ok: true });
  await arrive(database.db, me.token);
  expect(await home(me)).toEqual([]);
  expect(await stored(me)).toEqual(Object.fromEntries(FIRST_HOME.map(({ kind }) => [kind, 1])));
});

test('어느 가구든 가방에서 꺼내 놓고, 창고로 치울 수 있다', async () => {
  const me = await someone();
  // 받쳐 줄 탁자만 남기고 비운다
  for (const { id, kind } of await home(me))
    if (kind !== 'table') await act(me, { act: 'remove', opId: randomUUID(), id });
  const before = await stored(me);
  const kinds = Object.keys(FURNITURE) as FurnitureKind[];
  const lines = kinds.map((itemId) => ({
    ...({ ownerKind: 'bag', ownerId: me.characterId, itemId, delta: 1 } as const),
  }));
  const given = {
    opId: randomUUID(),
    characterId: me.characterId,
    epoch: me.epoch,
    reason: 'grant',
    lines,
  } as const;
  expect(await applyItems(database.db, given)).toMatchObject({ ok: true });
  for (const kind of kinds) {
    const layout = await home(me);
    const spot = spots(kind, 0, layout).find((one) => !trouble([...layout, { ...one, id: 0 }]));
    if (!spot) throw new Error(`${kind}: 놓을 자리가 없다`);
    const { column, row, turn } = spot;
    const put = { opId: randomUUID(), item: kind, from: 'bag', column, row, turn } as const;
    expect(await act(me, { act: 'place', ...put }), kind).toMatchObject({ ok: true });
    const placed = (await home(me)).find((one) => !layout.some(({ id }) => id === one.id));
    expect(placed, kind).toMatchObject({ kind, column, row });
    expect(await act(me, { act: 'remove', opId: randomUUID(), id: placed?.id ?? 0 })).toMatchObject({
      ok: true,
    });
  }
  const after = await stored(me);
  for (const kind of kinds) expect(after[kind], kind).toBe((before[kind] ?? 0) + 1);
});

test('같은 번호로 한꺼번에 놓고 치워도 한 번이고, 치운 뒤에 온 옛 부탁은 다시 놓지 않는다', async () => {
  const me = await someone();
  const { id } = await find(me, 'lamp');
  const take = { act: 'remove', opId: randomUUID(), id } as const;
  const taken = await Promise.all(Array.from({ length: 30 }, () => act(me, take)));
  expect(taken.every(({ ok }) => ok)).toBe(true);
  expect(await stored(me)).toEqual({ lamp: 1 });

  const put = {
    ...({ act: 'place', opId: randomUUID(), item: 'lamp', from: 'storage' } as const),
    ...({ column: 10, row: 6, turn: 0 } as const),
  };
  const done = await Promise.all(Array.from({ length: 30 }, () => act(me, put)));
  expect(done.every(({ ok }) => ok)).toBe(true);
  expect((await home(me)).filter(({ kind }) => kind === 'lamp')).toHaveLength(1);
  expect(await stored(me)).toEqual({});
  await remove(me, 'lamp');
  expect(await act(me, put)).toMatchObject({ ok: true });
  expect((await home(me)).filter(({ kind }) => kind === 'lamp')).toHaveLength(0);
  expect(await stored(me)).toEqual({ lamp: 1 });
});

test('놓지 못하면 물건도 장부도 그대로이고, 자리를 바꾸면 같은 번호로 된다', async () => {
  const me = await someone();
  await remove(me, 'lamp');
  const opId = randomUUID();
  const put = (column: number, row: number, item: 'lamp' | 'bed' = 'lamp') =>
    act(me, { act: 'place', opId, item, from: 'storage', column, row, turn: 0 });
  expect(await put(0, 0)).toEqual({ ok: false, reason: 'room' });
  expect(await put(19, 9)).toEqual({ ok: false, reason: 'path' });
  expect(await put(10, 6, 'bed')).toEqual({ ok: false, reason: 'short' });
  expect(await stored(me)).toEqual({ lamp: 1 });
  expect(await database.db.$count(itemLedger, eq(itemLedger.opId, opId))).toBe(0);
  expect(await put(10, 6)).toMatchObject({ ok: true });
});

test('하나뿐인 것을 한꺼번에 여러 곳에 놓아도 하나만 놓인다', async () => {
  const me = await someone();
  await remove(me, 'lamp');
  const spots = [9, 10, 11, 12, 13, 14, 15];
  const done = await Promise.all(
    spots.map((column) =>
      act(me, { act: 'place', opId: randomUUID(), item: 'lamp', from: 'storage', column, row: 6, turn: 0 }),
    ),
  );
  expect(done.filter(({ ok }) => ok)).toHaveLength(1);
  expect(trouble(await home(me))).toBeUndefined();
});

test('같은 자리로 한꺼번에 옮겨도 겹치지 않는다', async () => {
  const me = await someone();
  const layout = await home(me);
  const done = await Promise.all(
    layout.map(({ id }) => act(me, { act: 'move', id, column: 12, row: 6, turn: 0 })),
  );
  expect(done.some(({ ok }) => ok)).toBe(true);
  expect(trouble(await home(me))).toBeUndefined();
  expect(await home(me)).toHaveLength(layout.length);
});

test('옮기거나 치우면 위에 놓인 것이 따라간다', async () => {
  const me = await someone();
  const table = await find(me, 'table');
  expect(await act(me, { act: 'move', id: table.id, column: 12, row: 5, turn: 2 })).toMatchObject({
    ok: true,
  });
  expect(await find(me, 'tea')).toMatchObject({ column: 12, row: 5, turn: 2 });
  await remove(me, 'table');
  expect(await stored(me)).toEqual({ table: 1, tea: 1 });
});

test('남의 가구와 없는 가구는 건드리지 못하고, 권한을 잃은 방도 그렇다', async () => {
  const [me, other] = [await someone(), await someone()];
  const { id } = await find(other, 'bed');
  const bad = { ok: false, reason: 'bad' };
  const spot = { column: 0, row: 0, turn: 0 } as const;
  expect(await act(me, { act: 'remove', opId: randomUUID(), id })).toEqual(bad);
  expect(await act(me, { act: 'move', id, ...spot })).toEqual(bad);
  // 남이 쓴 번호로는 치운 셈이 되지 않는다
  const opId = randomUUID();
  await remove(other, 'lamp', opId);
  expect(await remove(me, 'lamp', opId)).toEqual(bad);
  const bag = { ownerKind: 'bag', ownerId: me.characterId, itemId: 'lamp', delta: 1 } as const;
  await applyItems(database.db, { ...me, opId: randomUUID(), reason: 'grant', lines: [bag] });
  await claimLease(database.db, me.characterId, 'next');
  const lost = { ok: false, reason: 'lost' };
  const lamp = await find(me, 'lamp');
  expect(await act(me, { act: 'move', id: lamp.id, ...spot })).toEqual(lost);
  expect(await act(me, { act: 'remove', opId: randomUUID(), id: lamp.id })).toEqual(lost);
  const put = { act: 'place', opId: randomUUID(), item: 'lamp', from: 'bag', column: 10, row: 6 } as const;
  expect(await act(me, { ...put, turn: 0 })).toEqual(lost);
});

test('장부에 없는 가구가 생기면 대조에 걸린다', async () => {
  const me = await someone();
  const [extra] = await database.db
    .insert(furniture)
    .values({ camperId: me.camperId, kind: 'lamp', column: 1, row: 7 })
    .returning();
  expect(await audit(database.db)).toEqual([
    { owner: `home ${me.camperId}`, item: 'lamp', held: 2, written: 1 },
  ]);
  await database.db.delete(furniture).where(eq(furniture.id, extra?.id ?? 0));
});
