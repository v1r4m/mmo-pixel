import type { ItemId } from '@caravan/content';
import type { Holding, Holdings, Store, Trouble, Whereabouts } from '@caravan/shared';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { characters, furniture, itemLedger, itemStacks } from '../db/schema.ts';

/** 아이템을 바꾸는 사람. epoch는 이 방이 가진 권한의 번호 */
export interface Actor {
  readonly characterId: string;
  readonly camperId: string;
  readonly epoch: number;
}

export interface Line {
  /** home이면 차에 놓은 가구다. 가구의 줄은 `services/home.ts`가 고친다 */
  readonly ownerKind: Whereabouts;
  readonly ownerId: string;
  readonly itemId: ItemId;
  /** 0이 아닌 정수 */
  readonly delta: number;
}

export interface Operation {
  readonly opId: string;
  readonly characterId: string;
  readonly epoch: number;
  readonly reason: 'grant' | 'stow' | 'share' | 'start' | 'place' | 'remove';
  readonly lines: readonly Line[];
}

/** repeated: 이미 한 일이라 아무것도 하지 않았다. lost: 권한을 잃었다. short: 모자란다. bad: 번호가 다른 부탁에 쓰였다 */
export type Applied =
  | { readonly ok: true; readonly repeated: boolean }
  | { readonly ok: false; readonly reason: 'lost' | 'short' | 'bad' | Trouble };

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** 던지면 트랜잭션이 되돌려진다 */
export class Undo extends Error {
  readonly result: Applied;
  constructor(result: Applied) {
    super('되돌린다');
    this.result = result;
  }
}

const keyOf = ({ ownerKind, ownerId, itemId }: Line): string => `${ownerKind} ${ownerId} ${itemId}`;

/**
 * 아이템을 바꾸는 단 하나의 길. 가진 것과 장부를 한 트랜잭션으로 고친다.
 * 같은 opId는 몇 번을, 몇 군데서 한꺼번에 불러도 한 번만 반영된다
 */
export async function applyItems(db: Db, operation: Operation): Promise<Applied> {
  return acting(db, operation, (tx) => writeItems(tx, operation));
}

/** 한 사람의 일은 차례로 한다. 권한은 끝날 때까지 빼앗기지 않는다. work가 `Undo`를 던지면 모두 없던 일이 된다 */
export async function acting(
  db: Db,
  { characterId, epoch }: Pick<Actor, 'characterId' | 'epoch'>,
  work: (tx: Tx) => Promise<void>,
): Promise<Applied> {
  try {
    await db.transaction(async (tx) => {
      const [actor] = await tx
        .select({ epoch: characters.leaseEpoch })
        .from(characters)
        .where(eq(characters.id, characterId))
        .for('no key update');
      if (actor?.epoch !== epoch) throw new Undo({ ok: false, reason: 'lost' });
      await work(tx);
    });
    return { ok: true, repeated: false };
  } catch (error) {
    if (error instanceof Undo) return error.result;
    throw error;
  }
}

/** 장부에 적고 가진 것을 바꾼다. `acting` 안에서만 부른다. 이미 한 일이거나 할 수 없으면 `Undo`를 던진다 */
export async function writeItems(tx: Tx, operation: Omit<Operation, 'epoch'>): Promise<void> {
  const { opId, characterId, reason, lines } = operation;
  if (!lines.length || lines.some(({ delta }) => !Number.isInteger(delta) || delta === 0))
    throw new Error('바꿀 것이 없거나 수가 잘못됐다');
  const written = await tx
    .insert(itemLedger)
    .values(lines.map((line, i) => ({ ...line, opId, line: i, characterId, reason })))
    .onConflictDoNothing()
    .returning({ line: itemLedger.line });
  if (written.length < lines.length) {
    // 일부만 적혔다면 줄 수가 다른 부탁이다
    const same = !written.length && (await sameOperation(tx, operation));
    throw new Undo(same ? { ok: true, repeated: true } : { ok: false, reason: 'bad' });
  }
  // 언제나 같은 차례로 잠가야 두 사람이 서로를 기다리며 멈추지 않는다
  const sorted = [...lines].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0));
  for (const line of sorted) if (!(await change(tx, line))) throw new Undo({ ok: false, reason: 'short' });
}

/** 이 번호로 이미 적힌 것이 같은 사람의 같은 부탁인지 */
async function sameOperation(
  tx: Tx,
  { opId, characterId, reason, lines }: Omit<Operation, 'epoch'>,
): Promise<boolean> {
  const before = await tx
    .select()
    .from(itemLedger)
    .where(eq(itemLedger.opId, opId))
    .orderBy(asc(itemLedger.line));
  return (
    before.length === lines.length &&
    before.every((row, i) => {
      const line = lines[i];
      return (
        line !== undefined &&
        row.characterId === characterId &&
        row.reason === reason &&
        row.delta === line.delta &&
        keyOf(row) === keyOf(line)
      );
    })
  );
}

/** 모자라면 false */
async function change(tx: Tx, { ownerKind, ownerId, itemId, delta }: Line): Promise<boolean> {
  if (ownerKind === 'home') return true;
  if (delta > 0) {
    await tx
      .insert(itemStacks)
      .values({ ownerKind, ownerId, itemId, qty: delta })
      .onConflictDoUpdate({
        target: [itemStacks.ownerKind, itemStacks.ownerId, itemStacks.itemId],
        set: { qty: sql`${itemStacks.qty} + ${delta}` },
      });
    return true;
  }
  const here = and(
    eq(itemStacks.ownerKind, ownerKind),
    eq(itemStacks.ownerId, ownerId),
    eq(itemStacks.itemId, itemId),
  );
  const [stack] = await tx.select({ qty: itemStacks.qty }).from(itemStacks).where(here).for('update');
  const rest = (stack?.qty ?? 0) + delta;
  if (rest < 0) return false;
  if (rest === 0) await tx.delete(itemStacks).where(here);
  else await tx.update(itemStacks).set({ qty: rest }).where(here);
  return true;
}

/** 가방과 창고에 든 것 */
export async function holdingsOf(
  db: Db,
  { characterId, camperId }: Pick<Actor, 'characterId' | 'camperId'>,
): Promise<Holdings> {
  const rows = await db
    .select({ kind: itemStacks.ownerKind, item: itemStacks.itemId, qty: itemStacks.qty })
    .from(itemStacks)
    .where(
      or(
        and(eq(itemStacks.ownerKind, 'bag'), eq(itemStacks.ownerId, characterId)),
        and(eq(itemStacks.ownerKind, 'storage'), eq(itemStacks.ownerId, camperId)),
      ),
    )
    .orderBy(asc(itemStacks.itemId));
  const of = (store: Store) =>
    rows.filter(({ kind }) => kind === store).map(({ item, qty }) => ({ item, qty }));
  return { bag: of('bag'), storage: of('storage') };
}

export interface Stowing {
  readonly opId: string;
  readonly item: ItemId;
  readonly qty: number;
  readonly to: Store;
}

/** 가방과 창고 사이로 옮긴다 */
export function stow(
  db: Db,
  { characterId, camperId, epoch }: Actor,
  { opId, item, qty, to }: Stowing,
): Promise<Applied> {
  const line = (ownerKind: Store, delta: number): Line => ({
    ownerKind,
    ownerId: ownerKind === 'bag' ? characterId : camperId,
    itemId: item,
    delta,
  });
  const lines = [line(to === 'bag' ? 'storage' : 'bag', -qty), line(to, qty)];
  return applyItems(db, { opId, characterId, epoch, reason: 'stow', lines });
}

/** 나눔 상자에 든 것. camperId는 상자가 딸린 차 */
export function boxOf(db: Db, camperId: string): Promise<Holding[]> {
  return db
    .select({ item: itemStacks.itemId, qty: itemStacks.qty })
    .from(itemStacks)
    .where(and(eq(itemStacks.ownerKind, 'box'), eq(itemStacks.ownerId, camperId)))
    .orderBy(asc(itemStacks.itemId));
}

export interface Sharing {
  readonly opId: string;
  readonly item: ItemId;
  readonly qty: number;
  readonly to: 'bag' | 'box';
  /** 상자가 딸린 차의 번호. 남의 차여도 된다 */
  readonly box: string;
}

/** 내 가방과 나눔 상자 사이로 옮긴다. 마지막 하나를 여럿이 집으면 상자의 줄을 먼저 잠근 한 사람만 갖는다 */
export function share(
  db: Db,
  { characterId, epoch }: Actor,
  { opId, item, qty, to, box }: Sharing,
): Promise<Applied> {
  const line = (ownerKind: Sharing['to'], delta: number): Line => ({
    ownerKind,
    ownerId: ownerKind === 'bag' ? characterId : box,
    itemId: item,
    delta,
  });
  const lines = [line(to === 'bag' ? 'box' : 'bag', -qty), line(to, qty)];
  return applyItems(db, { opId, characterId, epoch, reason: 'share', lines });
}

export interface Mismatch {
  readonly owner: string;
  readonly item: string;
  readonly held: number;
  readonly written: number;
}

/** 장부의 합과, 가진 것과 놓아 둔 가구가 다른 곳. 하나라도 있으면 복제나 유실이 있었다 */
export async function audit(db: Db): Promise<Mismatch[]> {
  const { rows } = await db.execute<{ owner: string; item: string; held: number; written: number }>(sql`
    select coalesce(s.owner_kind || ' ' || s.owner_id, l.owner) as owner, coalesce(s.item_id, l.item_id) as item,
      coalesce(s.qty, 0) as held, coalesce(l.total, 0)::int as written
    from (
      select owner_kind, owner_id, item_id, qty from ${itemStacks}
      union all
      select 'home', camper_id, kind, count(*)::int from ${furniture} group by camper_id, kind
    ) s
    full join (
      select owner_kind || ' ' || owner_id as owner, item_id, sum(delta) as total
      from ${itemLedger} group by owner_kind, owner_id, item_id
    ) l on l.owner = s.owner_kind || ' ' || s.owner_id and l.item_id = s.item_id
    where coalesce(s.qty, 0) <> coalesce(l.total, 0)`);
  return rows;
}
