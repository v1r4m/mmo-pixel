import type { Ground } from '@caravan/shared';
import { free } from '@caravan/shared';

interface Spot {
  readonly x: number;
  readonly z: number;
}

/** 새로 온 사람과 서 있는 사람 사이, m. 어깨가 겹치지 않는다 */
export const APART = 0.8;
/** 둘러보는 자리의 수. 마지막 자리는 14m쯤 떨어져 있다 */
const TRIES = 300;

/** 처음 설 자리. start에서 소용돌이로 나가며 발 디딜 수 있고 비어 있는 첫 자리. 없으면 start에 겹쳐 선다 */
export function openSpot(ground: Ground, start: Spot, people: Iterable<Spot>): Spot {
  const taken = [...people];
  for (let i = 0; i < TRIES; i++) {
    const [away, turn] = [APART * Math.sqrt(i), i * 2.4];
    const at = { x: start.x + away * Math.cos(turn), z: start.z + away * Math.sin(turn) };
    if (free(ground, at.x, at.z) && taken.every(({ x, z }) => Math.hypot(x - at.x, z - at.z) >= APART))
      return at;
  }
  return { x: start.x, z: start.z };
}
