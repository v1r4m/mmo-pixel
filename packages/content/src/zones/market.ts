import type { Ground, Place } from '@caravan/shared';
import { FIRST_HOME, floorplan, homeBlocks, post } from '@caravan/shared';

/** 집이 서는 x */
const HOME_X = -4.5;
/** 널다리의 가운데 x. 사람은 그 옆의 얕은 물로 걷는다 */
const WALKWAY = 2.75;

const STREET: Ground = {
  bounds: { left: -11, right: 10.5, back: -16, front: 4.4 },
  blocks: [
    ...homeBlocks(HOME_X),
    // 집 뒤의 건물들과 골목의 왼쪽
    { left: -14, right: 0.35, back: -20, front: -5.2 },
    { left: -1, right: 1.95, back: -20, front: -9 },
    { left: -1, right: 3.05, back: -20, front: -14.9 },
    // 찻집과 골목의 오른쪽
    { left: 5.75, right: 14, back: -20, front: -1.1 },
    { left: 5.2, right: 14, back: -20, front: -10.8 },
    post(5.35, 0.2, 0.12),
    { left: WALKWAY - 0.85, right: WALKWAY + 0.85, back: -8.5, front: -0.85 },
  ],
};

const place = { street: STREET, home: floorplan(FIRST_HOME, HOME_X) } satisfies Place;

/** 잠긴 시장 어귀에서 걸을 수 있는 곳. 그림은 클라이언트의 `scenes/market.ts` */
export const MARKET = {
  homeX: HOME_X,
  walkway: WALKWAY,
  street: STREET,
  place,
  /** 처음 서는 곳. heading은 라디안 */
  start: { x: 1.05, z: 1.5, heading: (7 * Math.PI) / 4 },
} as const;
