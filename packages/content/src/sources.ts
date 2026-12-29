import type { Shares } from './materials.ts';
import type { Foe, Gather } from './schema.ts';

/** 줍는 지점의 종류. 어디에 놓을지는 지역이 정한다 */
export const GATHERS = {
  junkHeap: {
    name: '고물 더미',
    zones: ['neon-shallows', 'salt-highway'],
    finds: { scrap: 5, screws: 4, wire: 3, rubber: 2, circuit: 1 },
  },
  deadSign: {
    name: '떨어진 간판',
    zones: ['neon-shallows'],
    finds: { tube: 4, glass: 3, wire: 2, dye: 1 },
  },
  lostBag: {
    name: '버려진 가방',
    zones: ['neon-shallows', 'salt-highway'],
    finds: { cloth: 4, paper: 3, stuffing: 2, dye: 1 },
  },
  crate: {
    name: '부서진 상자',
    zones: ['neon-shallows', 'salt-highway', 'greenhouse-dome'],
    finds: { plank: 5, screws: 2, paper: 2 },
  },
  weeds: {
    name: '틈새에 난 풀',
    zones: ['neon-shallows', 'greenhouse-dome'],
    finds: { herb: 4, seeds: 3, clay: 2 },
  },
  wreck: {
    name: '버려진 차',
    zones: ['salt-highway'],
    finds: { scrap: 4, rubber: 3, glass: 2, stuffing: 2, circuit: 1 },
  },
  saltCrust: { name: '소금 결정', zones: ['salt-highway'], finds: { salt: 1 } },
  desertCactus: {
    name: '사막 선인장',
    zones: ['salt-highway'],
    finds: { cactusFruit: 4, dye: 2, seeds: 1 },
  },
  stump: {
    name: '이끼 낀 그루터기',
    zones: ['greenhouse-dome'],
    finds: { mushroom: 5, plank: 2, herb: 2 },
  },
  seedBed: {
    name: '묵은 모종판',
    zones: ['greenhouse-dome'],
    finds: { seeds: 4, clay: 3, herb: 1 },
  },
} as const satisfies Record<string, Gather & { finds: Shares }>;
export type GatherKind = keyof typeof GATHERS;

/** 적과 전리품. 싸움의 수치는 전투를 만들 때 더한다(ROADMAP M5) */
export const FOES = {
  drone: {
    name: '배달 드론',
    zones: ['neon-shallows', 'salt-highway'],
    drops: { circuit: 3, wire: 3, paper: 2, cloth: 2 },
  },
  sweeper: {
    name: '청소 로봇',
    zones: ['neon-shallows', 'greenhouse-dome'],
    drops: { screws: 3, rubber: 3, plank: 2, cloth: 2, clay: 1 },
  },
  solarCrab: {
    name: '태양광 게',
    zones: ['salt-highway'],
    drops: { glass: 3, scrap: 3, wire: 2, salt: 2 },
  },
  vineBot: {
    name: '덩굴 로봇',
    zones: ['greenhouse-dome'],
    drops: { stuffing: 3, clay: 2, dye: 2, seeds: 2 },
  },
  adTower: {
    name: '떠다니는 광고탑',
    zones: ['neon-shallows'],
    big: true,
    drops: { tube: 4, glass: 3, dye: 2, circuit: 2 },
  },
  towTruck: {
    name: '사족보행 견인차',
    zones: ['salt-highway'],
    big: true,
    drops: { scrap: 4, rubber: 3, screws: 3, stuffing: 2 },
  },
  gardener: {
    name: '정원사 기계',
    zones: ['greenhouse-dome'],
    big: true,
    drops: { seeds: 4, plank: 3, clay: 3, mushroom: 2 },
  },
} as const satisfies Record<string, Foe & { drops: Shares }>;
export type FoeKind = keyof typeof FOES;
