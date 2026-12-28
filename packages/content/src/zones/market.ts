import type { Ground } from '@caravan/shared';
import { homeBlocks, post } from '@caravan/shared';

/** 시장 앞의 자리. 가장 먼저 온 차가 선다 */
const HOME_X = -4.5;
/** 이웃한 자리의 간격, m. 차 사이로 사람이 지나고 두 차의 차양이 겹치지 않는다 */
const PITCH = 11;
/** 시장 오른쪽의 첫 자리 */
const EAST = 25.5;
/** 시장에서 가까운 자리부터 채운다: 왼쪽 여섯, 오른쪽 여섯 */
const CAMPS = Array.from({ length: 12 }, (_, i) =>
  i % 2 ? EAST + ((i - 1) / 2) * PITCH : HOME_X - (i / 2) * PITCH,
);
/** 외곽 주차장의 문이 달린 차 */
const LOT = -73;
/** 자리 사이의 전기 기둥. 시장에서 보이는 두 자리에는 없다 */
const HOOKUPS = CAMPS.filter((x) => x < -20 || x > 20).map((x) => ({ x: x + 5.62, z: -0.9 }));
/** 길가의 가로등 */
const STREETLIGHTS = [-65, -43, -21, 31, 53, 75].map((x) => ({ x, z: -3.6 }));
/** 널다리의 가운데 x. 사람은 그 옆의 얕은 물로 걷는다 */
const WALKWAY = 2.75;

const STREET: Ground = {
  bounds: { left: -85, right: 91, back: -16, front: 4.4 },
  blocks: [
    ...homeBlocks(LOT),
    // 집 뒤의 건물들과 골목의 왼쪽
    { left: -14, right: 0.35, back: -20, front: -5.2 },
    { left: -1, right: 1.95, back: -20, front: -9 },
    { left: -1, right: 3.05, back: -20, front: -14.9 },
    // 찻집과 골목의 오른쪽
    { left: 5.75, right: 11.8, back: -20, front: -1.1 },
    { left: 11.8, right: 19.9, back: -20, front: -2.2 },
    // 양쪽 캠프 뒤의 난간
    { left: -95, right: -14, back: -20, front: -5 },
    { left: 14, right: 100, back: -20, front: -5 },
    ...HOOKUPS.map(({ x, z }) => post(x, z, 0.16)),
    ...STREETLIGHTS.map(({ x, z }) => post(x, z)),
    { left: 5.2, right: 14, back: -20, front: -10.8 },
    post(5.35, 0.2, 0.12),
    { left: WALKWAY - 0.85, right: WALKWAY + 0.85, back: -8.5, front: -0.85 },
  ],
};

/** 잠긴 시장 어귀에서 걸을 수 있는 곳. 그림은 클라이언트의 `scenes/market.ts` */
export const MARKET = {
  homeX: HOME_X,
  walkway: WALKWAY,
  street: STREET,
  camps: CAMPS,
  lot: LOT,
  hookups: HOOKUPS,
  streetlights: STREETLIGHTS,
  /** 처음 서는 곳. heading은 라디안 */
  start: { x: 1.05, z: 1.5, heading: (7 * Math.PI) / 4 },
} as const;
