import type { Access, Exterior, Paint } from '@caravan/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { campers, characters } from '../db/schema.ts';

/** 한 사람을 쓸 권한. epoch가 가장 큰 쪽만 쓸 수 있다. (docs/design/03-architecture.md §5.5) */
export interface Lease {
  readonly epoch: number;
  readonly zoneId: string;
  readonly x: number;
  readonly z: number;
}

export interface Place {
  readonly zoneId: string;
  readonly x: number;
  readonly z: number;
}

/**
 * 권한을 가져온다. 누가 갖고 있든 빼앗는다. 마지막으로 저장한 자리를 돌려준다.
 * 지역의 방이 가져가면 여행이 끝난 것이다. 길 위의 방(onRoad)이 가져가면 여행은 이어진다
 */
export async function claimLease(db: Db, characterId: string, owner: string, onRoad = false): Promise<Lease> {
  return db.transaction(async (tx) => {
    const [lease] = await tx
      .update(characters)
      .set({
        leaseOwner: owner,
        leaseEpoch: sql`${characters.leaseEpoch} + 1`,
        ...(!onRoad && { status: 'settled' as const }),
      })
      .where(eq(characters.id, characterId))
      .returning({
        epoch: characters.leaseEpoch,
        zoneId: characters.zoneId,
        x: characters.x,
        z: characters.z,
      });
    if (!lease) throw new Error('없는 사람이다');
    if (!onRoad)
      await tx
        .update(campers)
        .set({ status: 'settled', zoneId: lease.zoneId })
        .where(and(eq(campers.characterId, characterId), eq(campers.status, 'traveling')));
    return lease;
  });
}

/**
 * 함께 탄 사람들과 저마다의 차를 한꺼번에 길 위로 옮긴다. 자리는 벌써 도착할 곳으로 적는다:
 * 여기서부터는 언제 서버가 꺼져도 모두 도착할 곳에서 깬다.
 * 한 사람이라도 권한을 잃었으면 아무도 옮기지 않고 false
 */
export async function depart(
  db: Db,
  riders: readonly { readonly id: string; readonly epoch: number }[],
  owner: string,
  place: Place,
): Promise<boolean> {
  const ids = riders.map(({ id }) => id);
  return db.transaction(async (tx) => {
    // 차례를 정해 잠가야 엇갈려 기다리지 않는다
    const held = await tx
      .select({ id: characters.id, epoch: characters.leaseEpoch })
      .from(characters)
      .where(inArray(characters.id, ids))
      .orderBy(asc(characters.id))
      .for('no key update');
    const now = new Map(held.map(({ id, epoch }) => [id, epoch]));
    if (!riders.length || riders.some(({ id, epoch }) => now.get(id) !== epoch)) return false;
    await tx
      .update(characters)
      .set({
        ...place,
        status: 'traveling',
        leaseOwner: owner,
        leaseEpoch: sql`${characters.leaseEpoch} + 1`,
      })
      .where(inArray(characters.id, ids));
    await tx
      .update(campers)
      .set({ zoneId: place.zoneId, status: 'traveling' })
      .where(inArray(campers.characterId, ids));
    return true;
  });
}

/** 자리를 저장한다. leaving이면 권한도 내려놓는다. 권한을 잃었으면 아무것도 쓰지 않고 false */
export async function savePlace(
  db: Db,
  characterId: string,
  epoch: number,
  { zoneId, x, z }: Place,
  leaving = false,
): Promise<boolean> {
  const saved = await db
    .update(characters)
    .set({ zoneId, x, z, ...(leaving && { leaseOwner: null }) })
    .where(and(eq(characters.id, characterId), eq(characters.leaseEpoch, epoch)))
    .returning({ id: characters.id });
  return saved.length > 0;
}

/** 차에 들어올 수 있는 사람이나 겉모습을 정한다. 권한을 잃었으면 아무것도 쓰지 않고 false */
export async function setCamper(
  db: Db,
  { characterId, camperId, epoch }: { characterId: string; camperId: string; epoch: number },
  what: { readonly access: Access } | { readonly paint: Paint } | { readonly exterior: Exterior },
): Promise<boolean> {
  const saved = await db
    .update(campers)
    .set(what)
    .from(characters)
    .where(
      and(
        eq(campers.id, camperId),
        eq(campers.characterId, characters.id),
        eq(characters.id, characterId),
        eq(characters.leaseEpoch, epoch),
      ),
    )
    .returning({ id: campers.id });
  return saved.length > 0;
}
