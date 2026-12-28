import type { Access, Exterior, Paint } from '@caravan/shared';
import { and, eq, sql } from 'drizzle-orm';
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

/** 권한을 가져온다. 누가 갖고 있든 빼앗는다. 마지막으로 저장한 자리를 돌려준다 */
export async function claimLease(db: Db, characterId: string, owner: string): Promise<Lease> {
  const [lease] = await db
    .update(characters)
    .set({ leaseOwner: owner, leaseEpoch: sql`${characters.leaseEpoch} + 1` })
    .where(eq(characters.id, characterId))
    .returning({
      epoch: characters.leaseEpoch,
      zoneId: characters.zoneId,
      x: characters.x,
      z: characters.z,
    });
  if (!lease) throw new Error('없는 사람이다');
  return lease;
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
