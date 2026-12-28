import type { Campsite } from '@caravan/shared';
import { MARKET } from './zones/market.ts';

export * from './items.ts';
export { CAMP_LAND } from './zones/camp-land.ts';
export { MARKET } from './zones/market.ts';
export { ROAD } from './zones/road.ts';

export const ZONE_IDS = ['neon-shallows', 'salt-highway', 'greenhouse-dome'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];
/** 화면에 적는 이름 */
export const ZONE_NAMES: Readonly<Record<ZoneId, string>> = {
  'neon-shallows': '물네온 거리',
  'salt-highway': '소금 고속도로',
  'greenhouse-dome': '온실 돔',
};

export interface Land extends Campsite {
  readonly start: { readonly x: number; readonly z: number; readonly heading: number };
}

/** 걸을 수 있는 지역. 얕은 네온은 아직 시장 어귀뿐이고, 나머지는 그 지역을 만들 때 넣는다 */
export const LANDS: Readonly<Partial<Record<ZoneId, Land>>> = { 'neon-shallows': MARKET };
