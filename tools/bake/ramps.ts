/** 모든 램프는 여기에만 둔다. 어두움 → 밝음. 그림자 쪽은 차갑게 돌린다. (docs/design/02-art-bible.md §6) */
import { px } from './kit/pixelcore.ts';

/** 지역의 기준색. 조명, 안개, 간판이 이 값에서 나온다 */
export const REGIONS = {
  'neon-shallows': { dark: 0x141a33, mid: 0x3c3e6a, neon: [0xff2d86, 0x2fe0ff], warm: 0xffb35c },
  'salt-highway': { dark: 0x3a2140, mid: 0xc0607a, neon: [0xff7a4a], warm: 0xffd89a },
  'greenhouse-dome': { dark: 0x0f2a2a, mid: 0x3f7a5c, neon: [0x8affc1], warm: 0xffc27a },
} as const;

/** 재질 램프의 단계 수. 몸통은 가운데(4)에 두고 위아래로 무늬가 움직일 자리를 남긴다 */
export const STEPS = 9;
const ramp = (...anchors: number[]): readonly number[] => px.rampFrom(anchors, STEPS);

/** 재질의 색은 빛 없는 중간 톤이다. 네온과 밤은 조명이 만든다 */
export const RAMPS = {
  asphalt: ramp(0x12141f, 0x2b2e3b, 0x4a4d58, 0x74757a),
  paver: ramp(0x1b1e2c, 0x474a5a, 0x757680, 0xa3a09e),
  concrete: ramp(0x20222f, 0x565a69, 0x8c8d93, 0xbdb9b2),
  shutter: ramp(0x1a2030, 0x44546a, 0x7a8b98, 0xb4bcbc),
  paint: ramp(0x10262e, 0x235562, 0x4b8a8c, 0x93bfb0),
  rust: ramp(0x1f1418, 0x553026, 0x8c543a, 0xc08c5c),
  tile: ramp(0x1c2a38, 0x5d7f86, 0xa3bdb6, 0xdfe5d5),
  grout: ramp(0x12161f, 0x2c343c, 0x4e5654, 0x75786e),
  glass: ramp(0x0c1224, 0x1c2d4a, 0x355470, 0x5f8494),
  /** 불 켜진 실내. 발광으로만 쓴다 */
  lit: ramp(0x2a1420, 0x7a4030, 0xd08a48, 0xffdc98),
  /** 실내에 거는 네온관. 발광으로만 쓴다 */
  rose: ramp(0x2a1024, 0x7a2450, 0xd0487e, 0xff9cba),
  frame: ramp(0x0e1018, 0x262a36, 0x474c58, 0x737880),
  tarpRed: ramp(0x260f20, 0x70243a, 0xb0484a, 0xe08c70),
  tarpCream: ramp(0x2c2430, 0x776a68, 0xb8a892, 0xe6dab8),
  brick: ramp(0x221a26, 0x61414a, 0x966258, 0xc09078),
  mortar: ramp(0x1a1a26, 0x40414c, 0x6c6a6c, 0x98948c),
  wood: ramp(0x1a1218, 0x4a3330, 0x7d5a44, 0xb08a62),
  zinc: ramp(0x1c2230, 0x4e5a68, 0x84919a, 0xbcc4c2),
  /** 간판 판. 네온이 떠 보이도록 어둡게 둔다 */
  signNavy: ramp(0x141a30, 0x2a3354, 0x46527a, 0x6c7aa0),
  signPlum: ramp(0x20142c, 0x432a50, 0x6a4a74, 0x927698),
  signOlive: ramp(0x1c2018, 0x3e4436, 0x646a56, 0x8c9078),
  /** 원경 도시의 벽 */
  far: ramp(0x12162c, 0x2a3052, 0x4a5276, 0x7c84a0),
  /** 캠핑카의 띠와 차양. 폐허에서 가장 따뜻한 칠 */
  sun: ramp(0x2c1622, 0x7c3c2a, 0xc4763e, 0xf0b87c),
  leaf: ramp(0x10201e, 0x27483a, 0x4c7a4e, 0x93b070),
  steel: ramp(0x14161f, 0x363b47, 0x626873, 0x989c9f),
} as const;

/** 캠핑카에 칠할 수 있는 색. 차례가 저장되므로 뒤에만 붙인다. 앞의 셋이 처음 칠이다 */
export const COATS = {
  teal: RAMPS.paint,
  cream: RAMPS.tarpCream,
  amber: RAMPS.sun,
  red: RAMPS.tarpRed,
  green: RAMPS.leaf,
  navy: ramp(0x12182e, 0x2c3a62, 0x4a5e8c, 0x8496b8),
  plum: ramp(0x20142c, 0x4c2c58, 0x7a5282, 0xaa88a8),
  white: ramp(0x262c38, 0x6c7884, 0xb0b8b8, 0xe8eae0),
  charcoal: RAMPS.frame,
  mustard: ramp(0x2a2018, 0x6e5428, 0xb0903e, 0xe2d086),
  pink: ramp(0x2a1626, 0x7a4258, 0xb87c88, 0xe6bcb4),
  sky: ramp(0x14223a, 0x36587c, 0x6c94b4, 0xb0cfd8),
} as const;
