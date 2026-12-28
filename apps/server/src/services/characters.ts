import { randomInt } from 'node:crypto';
import { LANDS } from '@caravan/content';
import type { Access, Look } from '@caravan/shared';
import { DEFAULT_LOOKS, LOOK_SIZES } from '@caravan/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { characters } from '../db/schema.ts';
import type { Entry } from './auth.ts';
import { authenticate } from './auth.ts';
import { camperOf } from './home.ts';
import { blockedBy } from './social.ts';
import type { Aboard } from './travel.ts';

export interface Character {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  /** 지금 있거나 마지막에 있던 방의 번호. 인사하고 나갔으면 null */
  readonly room: string | null;
  /** 있는 지역. 여행 중이면 가는 지역 */
  readonly zoneId: string;
}

/** 방에 들고 들어가는 것 */
export interface Passport {
  readonly character: Character;
  readonly camper: { readonly id: string; readonly access: Access };
  /** 말을 가린 사람들 */
  readonly blocked: readonly string[];
  /** 다른 채널에서 이 사람을 따라왔다. 그 곁에 선다 */
  readonly beside?: string;
  /** 차를 타고 왔다. 그 차 안의 있던 자리에 있는다 */
  readonly aboard?: Aboard;
}

export type Arrival = (Entry & { ok: false }) | ({ readonly ok: true } & Passport);

/** 이름을 고르는 화면이 생기기 전까지(ROADMAP M7-1) 붙이는 이름 */
const HOW = '젖은 느린 푸른 조용한 졸린 낡은 길잃은 반짝이는 늦은 따뜻한 녹슨 떠도는'.split(' ');
const WHO = '우산 고래 라디오 고양이 나침반 등대 주전자 전봇대 까마귀 담요 손전등 기차'.split(' ');
const FIRST_ZONE = 'neon-shallows';

const pick = <T>(of: readonly T[]): T => of[randomInt(of.length)] as T;

/** 이미 있는 이름이면 뒤에 수를 붙인다 */
const newName = (tries: number): string =>
  `${pick(HOW)} ${pick(WHO)}${tries ? ` ${randomInt(2, 10 ** Math.min(6, tries + 1))}` : ''}`;

/** 예쁘게 맞춰 둔 여섯 벌에서 색만 바꾼다 */
const newLook = (): Look => ({
  ...pick(DEFAULT_LOOKS),
  colors: LOOK_SIZES.colors.map((size) => randomInt(size)) as unknown as Look['colors'],
});

/** 계정의 사람. 처음이면 만든다. 같은 계정이 동시에 불러도 하나만 생긴다 */
export async function characterOf(
  db: Db,
  accountId: string,
  nameFor: (tries: number) => string = newName,
): Promise<Character> {
  const start = LANDS[FIRST_ZONE]?.start;
  if (!start) throw new Error('처음 서는 지역이 없다');
  for (let tries = 0; tries < 20; tries++) {
    const [found] = await db
      .select({
        id: characters.id,
        name: characters.name,
        look: characters.look,
        room: characters.leaseOwner,
        zoneId: characters.zoneId,
      })
      .from(characters)
      .where(eq(characters.accountId, accountId));
    if (found) return found;
    // 이름이 겹치거나 다른 접속이 먼저 만들었으면 아무 일도 없고, 다시 찾아본다
    await db
      .insert(characters)
      .values({
        accountId,
        name: nameFor(tries),
        look: newLook(),
        zoneId: FIRST_ZONE,
        x: start.x,
        z: start.z,
      })
      .onConflictDoNothing();
  }
  throw new Error('이름을 짓지 못했다');
}

/** 토큰의 주인을 들인다 */
export async function arrive(db: Db, token: string): Promise<Arrival> {
  const entry = await authenticate(db, token);
  if (!entry.ok) return entry;
  const character = await characterOf(db, entry.accountId);
  const [camper, blocked] = await Promise.all([
    camperOf(db, character.id, FIRST_ZONE),
    blockedBy(db, character.id),
  ]);
  return { ok: true, character, camper, blocked };
}
