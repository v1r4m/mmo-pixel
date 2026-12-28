import { homeBlocks } from '@caravan/shared';
import type { Land } from '../index.ts';

/** 게임에는 나오지 않는 시험용 땅. 자리 12곳이 한 줄로 서고, 왼쪽 끝에 주차장의 차가 있다 */
export const CAMP_LAND: Land = {
  street: {
    bounds: { left: -90, right: 80, back: -6, front: 8 },
    blocks: homeBlocks(-80),
  },
  camps: Array.from({ length: 12 }, (_, i) => -60 + i * 11),
  lot: -80,
  start: { x: 0, z: 5, heading: 0 },
};
