import { randomInt } from 'node:crypto';
import type { ItemId } from '@caravan/content';
import type { Access, Exterior, FurnitureKind, Paint, Piece, Seat, Store, Turn } from '@caravan/shared';
import {
  BARE,
  FIRST_EXTERIORS,
  FIRST_HOME,
  FIRST_PAINTS,
  isExterior,
  isPaint,
  lifted,
  moved,
  PLAIN,
  trouble,
} from '@caravan/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { campers, furniture, itemLedger } from '../db/schema.ts';
import type { Actor, Applied, Line, Tx } from './items.ts';
import { acting, Undo, writeItems } from './items.ts';

interface At {
  readonly column: number;
  readonly row: number;
  readonly turn: Turn;
}
/** 가구에 하는 일. 옮기기는 물건의 수를 바꾸지 않고 몇 번을 해도 같아 번호가 없다 */
export type Arranging =
  | ({
      readonly act: 'place';
      readonly opId: string;
      readonly item: ItemId & FurnitureKind;
      readonly from: Store;
    } & At)
  | ({ readonly act: 'move'; readonly id: number } & At)
  | { readonly act: 'remove'; readonly opId: string; readonly id: number };

export type Arranged = Extract<Applied, { ok: false }> | { readonly ok: true; readonly layout: Piece[] };

/** 차에 놓은 가구. 놓은 차례대로다 */
export function layoutOf(db: Db | Tx, camperId: string): Promise<Piece[]> {
  const { id, kind, column, row, turn } = furniture;
  return db
    .select({ id, kind, column, row, turn })
    .from(furniture)
    .where(eq(furniture.camperId, camperId))
    .orderBy(asc(id));
}

/** 차의 겉모습: 칠과 바깥에 둔 것 */
export interface Outside {
  readonly paint: Paint;
  readonly exterior: Exterior;
}
export async function outsideOf(db: Db, camperId: string): Promise<Outside> {
  const [camper] = await db
    .select({ paint: campers.paint, exterior: campers.exterior })
    .from(campers)
    .where(eq(campers.id, camperId));
  return {
    paint: isPaint(camper?.paint) ? camper.paint : PLAIN,
    exterior: isExterior(camper?.exterior) ? camper.exterior : BARE,
  };
}

export async function accessOf(db: Db, camperId: string): Promise<Access> {
  const [camper] = await db.select({ access: campers.access }).from(campers).where(eq(campers.id, camperId));
  return camper?.access ?? 'solo';
}

/** 가구를 놓고, 옮기고, 치운다. 배치와 가진 것과 장부가 한 트랜잭션이다. 같은 번호의 부탁은 한 번만 한다 */
export async function arrange(db: Db, who: Actor, what: Arranging): Promise<Arranged> {
  const work = { place, move, remove }[what.act] as (tx: Tx, who: Actor, what: Arranging) => Promise<void>;
  const done = await acting(db, who, (tx) => work(tx, who, what));
  return done.ok ? { ok: true, layout: await layoutOf(db, who.camperId) } : done;
}

type Act<A extends Arranging['act']> = Extract<Arranging, { act: A }>;

const check = (layout: readonly Seat[]): void => {
  const reason = trouble(layout);
  if (reason) throw new Undo({ ok: false, reason });
};

async function place(tx: Tx, { characterId, camperId }: Actor, what: Act<'place'>): Promise<void> {
  const { opId, item, from, column, row, turn } = what;
  const line = (ownerKind: Line['ownerKind'], ownerId: string, delta: number): Line => ({
    ownerKind,
    ownerId,
    itemId: item,
    delta,
  });
  const lines = [line(from, from === 'bag' ? characterId : camperId, -1), line('home', camperId, 1)];
  // 이미 한 일이면 여기서 끝난다. 그 뒤에 치웠어도 다시 놓지 않는다
  await writeItems(tx, { opId, characterId, reason: 'place', lines });
  const seat = { kind: item, column, row, turn };
  check([...(await layoutOf(tx, camperId)), seat]);
  await tx.insert(furniture).values({ camperId, ...seat });
}

async function move(tx: Tx, { camperId }: Actor, { id, ...to }: Act<'move'>): Promise<void> {
  const before = await layoutOf(tx, camperId);
  const after = moved(before, id, to);
  if (!after) throw new Undo({ ok: false, reason: 'bad' });
  check(after);
  for (const [i, { id: one, column, row, turn }] of after.entries())
    if (after[i] !== before[i])
      await tx.update(furniture).set({ column, row, turn }).where(eq(furniture.id, one));
}

/** 치운 것은 위에 놓인 것과 함께 창고로 간다 */
async function remove(tx: Tx, { characterId, camperId }: Actor, { opId, id }: Act<'remove'>): Promise<void> {
  // 이미 치운 가구는 배치에 없어 줄을 견줄 수 없다. 번호로 먼저 찾는다
  const [before] = await tx
    .select({ characterId: itemLedger.characterId, reason: itemLedger.reason })
    .from(itemLedger)
    .where(eq(itemLedger.opId, opId))
    .limit(1);
  if (before) {
    const same = before.characterId === characterId && before.reason === 'remove';
    throw new Undo(same ? { ok: true, repeated: true } : { ok: false, reason: 'bad' });
  }
  const layout = await layoutOf(tx, camperId);
  const gone = lifted(layout, id);
  if (!gone.length) throw new Undo({ ok: false, reason: 'bad' });
  const lines = countOf(gone).flatMap(([itemId, count]): Line[] => [
    { ownerKind: 'home', ownerId: camperId, itemId, delta: -count },
    { ownerKind: 'storage', ownerId: camperId, itemId, delta: count },
  ]);
  await writeItems(tx, { opId, characterId, reason: 'remove', lines });
  const ids = gone.map((piece) => piece.id);
  await tx.delete(furniture).where(and(eq(furniture.camperId, camperId), inArray(furniture.id, ids)));
}

function countOf(seats: readonly Seat[]): [FurnitureKind, number][] {
  const counts = new Map<FurnitureKind, number>();
  for (const { kind } of seats) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts];
}

/** 이미 정한 것은 두고, 빈 것만 새로 뽑은 것으로 채운다 */
const kept = (column: typeof campers.paint | typeof campers.exterior) =>
  sql`case when ${column} = '{}'::jsonb then excluded.${sql.identifier(column.name)} else ${column} end`;

/** 이 사람의 차. 없으면 만들고 처음 가구를 놓는다. 칠하거나 바깥을 꾸민 적이 없으면 처음 것을 하나 뽑아 준다 */
export async function camperOf(
  db: Db,
  characterId: string,
  zoneId: string,
): Promise<{ id: string; access: Access }> {
  const paint = FIRST_PAINTS[randomInt(FIRST_PAINTS.length)] ?? PLAIN;
  const exterior = FIRST_EXTERIORS[randomInt(FIRST_EXTERIORS.length)] ?? BARE;
  await db
    .insert(campers)
    .values({ characterId, zoneId, paint, exterior })
    .onConflictDoUpdate({
      target: campers.characterId,
      set: { paint: kept(campers.paint), exterior: kept(campers.exterior) },
      setWhere: sql`'{}'::jsonb in (${campers.paint}, ${campers.exterior})`,
    });
  const [camper] = await db
    .select({ id: campers.id, access: campers.access })
    .from(campers)
    .where(eq(campers.characterId, characterId));
  if (!camper) throw new Error('차를 만들지 못했다');
  await settle(db, characterId, camper.id);
  return camper;
}

/** 처음 가구를 한 번만 준다. 장부의 번호가 차의 번호라 몇 번을 불러도 한 번이고, 모두 치운 뒤에도 다시 주지 않는다 */
async function settle(db: Db, characterId: string, camperId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [first, ...rest] = countOf(FIRST_HOME).map(([itemId, delta], line) => ({
      ...{ opId: camperId, line, characterId, reason: 'start' },
      ...{ ownerKind: 'home' as const, ownerId: camperId, itemId, delta },
    }));
    if (!first) return;
    // 첫 줄로만 가린다. 뒤에 처음 가구가 늘어도 이미 받은 차에는 더 주지 않는다
    const written = await tx
      .insert(itemLedger)
      .values(first)
      .onConflictDoNothing()
      .returning({ line: itemLedger.line });
    if (!written.length) return;
    if (rest.length) await tx.insert(itemLedger).values(rest);
    await tx.insert(furniture).values(FIRST_HOME.map((seat) => ({ camperId, ...seat })));
  });
}
