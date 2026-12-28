import type { Land } from '../index.ts';

/** 달리는 차 한 대뿐인 땅. 차 밖에는 설 곳이 없고 문은 열리지 않는다 */
export const ROAD: Land = {
  street: { bounds: { left: -1, right: 1, back: 2, front: 3 }, blocks: [] },
  camps: [0],
  lot: -100,
  sealed: true,
  start: { x: 0, z: 2.5, heading: 0 },
};
