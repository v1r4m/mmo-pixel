import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { characters } from '../src/db/schema.ts';
import { createGuest } from '../src/services/auth.ts';
import { arrive } from '../src/services/characters.ts';
import { claimLease, savePlace } from '../src/services/leases.ts';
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
