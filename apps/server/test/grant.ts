import { randomUUID } from 'node:crypto';
import type { ItemId } from '@caravan/content';
import type { Client } from '@colyseus/core';
import { eq } from 'drizzle-orm';
import type { Db } from '../src/db/client.ts';
import { characters } from '../src/db/schema.ts';
import type { Passport } from '../src/services/characters.ts';
import { applyItems } from '../src/services/items.ts';

/** 시험의 사람에게 물건을 준다. 줍기와 제작이 생기기 전까지 물건을 얻는 길은 이것뿐이다 */
export async function grant(db: Db, client: Client, itemId: ItemId, qty: number): Promise<boolean> {
  const characterId = (client.auth as Passport).character.id;
  const [who] = await db
    .select({ epoch: characters.leaseEpoch })
    .from(characters)
    .where(eq(characters.id, characterId));
  const lines = [{ ownerKind: 'bag', ownerId: characterId, itemId, delta: qty }] as const;
  const operation = {
    opId: randomUUID(),
    characterId,
    epoch: who?.epoch ?? -1,
    reason: 'grant',
    lines,
  } as const;
  return (await applyItems(db, operation)).ok;
}
