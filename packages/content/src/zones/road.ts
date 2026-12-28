import type { Land } from '../index.ts';

/** 지역의 땅과 겹치지 않는 먼 곳이라, 화면은 한 장면 안에 길을 함께 지어 두고 옮겨 간다 */
const FAR = 400;

/** 달리는 차 한 대뿐인 땅. 차 밖에는 설 곳이 없고 문은 열리지 않는다 */
export const ROAD: Land = {
  street: { bounds: { left: FAR - 1, right: FAR + 1, back: 2, front: 3 }, blocks: [] },
  camps: [FAR],
  lot: FAR - 100,
  sealed: true,
  start: { x: FAR, z: 2.5, heading: 0 },
};
