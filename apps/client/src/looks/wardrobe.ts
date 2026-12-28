import type { Look } from '@caravan/shared';
import { rampFrom } from '../../../../vendor/pixelcore/assets/engine/pixelcore.js';

/** 번호가 가리키는 옷과 색. 배열은 뒤에만 붙인다. (packages/shared/src/look.ts의 LOOK_SIZES와 길이가 같다) */
type Row = Record<string, unknown>;

/** size는 키, 텍셀 */
export const BUILDS: readonly { readonly build: number; readonly size: number }[] = [
  { build: 0.88, size: 53 },
  { build: 1, size: 56 },
  { build: 1.22, size: 59 },
];

/** 짧은 머리, 단발, 긴 머리, 등까지, 수염 난 더벅머리 */
export const HAIRS: readonly { hairLen: number; beard?: boolean }[] = [
  { hairLen: 0 },
  { hairLen: 0.045 },
  { hairLen: 0.1 },
  { hairLen: 0.17 },
  { hairLen: 0.02, beard: true },
];

export interface Outfit {
  readonly row: Row;
  /** 이 옷이 쓰는 색 칸. 값은 colors 가운데 어느 것에서 오는지 */
  readonly wears: Readonly<Record<string, 'top' | 'legs' | 'accent'>>;
  /** 서 있을 때의 팔 */
  readonly stance?: 'fold' | 'hips' | 'hold' | 'pockets';
  /** 덧그리는 짜임 */
  readonly detail?: 'apron' | 'goggles' | 'pleats';
  /** 겉옷의 거칠기. 없으면 마른 천 */
  readonly slick?: number;
  /** 두건 안으로 머리를 넣는다 */
  readonly hidesHair?: boolean;
  /** 밑단과 여밈을 따라 빛나는 줄, 0..7 */
  readonly glow?: number;
}

/** 배달부, 정비공, 떠돌이, 재즈바 가수, 비옷, 고물상. 1배율에서 윤곽만으로 갈리도록 밑단과 짐을 다르게 둔다 */
export const OUTFITS: readonly Outfit[] = [
  { row: { hem: 0.47, folds: 2, belt: true, hood: 'down' }, wears: { pack: 'accent' }, stance: 'pockets' },
  {
    row: { hem: 0.45, sleeve: 0.4, folds: 1, overSpan: [0.7, 0.24] },
    wears: { over: 'accent' },
    detail: 'apron',
    stance: 'hips',
  },
  {
    row: {
      hem: 0.44,
      drape: { ramp: 'cape', length: 0.4, width: 1.2, open: 0.12, folds: 5, hood: 'down' },
    },
    wears: { cape: 'accent' },
  },
  {
    row: { hem: 0.5, sleeve: 0.25, folds: 1, skirtHem: 0.2 },
    wears: { skirt: 'accent' },
    detail: 'pleats',
    stance: 'fold',
  },
  {
    row: {
      hem: 0.4,
      drape: { ramp: 'cape', length: 0.25, width: 0.95, open: 0, folds: 2, hood: 'up', sleeves: 0.14 },
    },
    wears: { cape: 'top' },
    hidesHair: true,
    slick: 0.24,
    glow: 3,
  },
  {
    row: {
      hem: 0.44,
      folds: 2,
      belt: true,

      drape: { ramp: 'coat', from: 'waist', length: 0.11, width: 1.15, open: 0.1, folds: 4 },
    },
    wears: { coat: 'top', pack: 'accent' },
    detail: 'goggles',
    stance: 'hold',
  },
];

/** 가운데 다섯 단계만 쓴다. 명암은 조명이 만들고 그림에는 옷의 짜임만 남긴다 */
const ramps = (...rows: readonly (readonly number[])[]) =>
  rows.map((anchors) => rampFrom(anchors, 7).slice(1, 6));

/** 어두움 → 밝음. 그림자는 차갑게 */
export const COLORS = {
  skin: ramps(
    [0x6a3a38, 0xb87860, 0xf0c09c],
    [0x7a4848, 0xd09880, 0xffdcc0],
    [0x4a2830, 0x8a5444, 0xc88c68],
    [0x3a2230, 0x744a3e, 0xb07c5e],
    [0x5c343c, 0xa06a50, 0xdca47c],
  ),
  hair: ramps(
    [0x100e1a, 0x241e2e, 0x483e52],
    [0x24141c, 0x4c2c2a, 0x84543c],
    [0x3c2c30, 0x8a6a4c, 0xd8b47c],
    [0x34384c, 0x808a9c, 0xd8dce0],
    [0x3a1030, 0x9c2860, 0xf06a9c],
    [0x102c40, 0x1f7088, 0x62c8cc],
    [0x3a141c, 0x8c3a28, 0xd87848],
  ),
  top: ramps(
    [0x1c2038, 0x3e4c74, 0x7c90b0],
    [0x2c1828, 0x8a3440, 0xd87060],
    [0x182830, 0x2f6a68, 0x78b4a0],
    [0x30262c, 0x927440, 0xe8c468],
    [0x2c2c38, 0x7c7a80, 0xd0ccc0],
    [0x14141f, 0x32323f, 0x646472],
    [0x281c38, 0x64468a, 0xa88cc4],
    [0x20281e, 0x586640, 0x9ca870],
  ),
  legs: ramps(
    [0x12141f, 0x2a3048, 0x54607c],
    [0x18141c, 0x38303a, 0x6a5e62],
    [0x201c20, 0x5c4c40, 0x9c8668],
    [0x101c22, 0x26444a, 0x547a78],
    [0x241a24, 0x583444, 0x946070],
    [0x1c1c26, 0x505060, 0x9090a0],
  ),
  accent: ramps(
    [0x38182c, 0xa04058, 0xe48888],
    [0x10303c, 0x258494, 0x7cdcd4],
    [0x38241c, 0xb87030, 0xffc068],
    [0x1c1c2c, 0x4a4c68, 0x9094ac],
    [0x2a2018, 0x705840, 0xb89c70],
    [0x202c28, 0x48705c, 0x94b88c],
  ),
  /** 고를 수 없는 색 */
  shoes: rampFrom([0x0e0c14, 0x2c2630, 0x5c505c], 5),
} as const;

/** 처음 고르는 화면에 놓이는 여섯 사람 */
export const DEFAULT_LOOKS: readonly Look[] = [
  { build: 1, hair: 0, outfit: 0, colors: [0, 0, 0, 1, 2] },
  { build: 2, hair: 4, outfit: 1, colors: [3, 6, 4, 0, 4] },
  { build: 1, hair: 2, outfit: 2, colors: [4, 1, 4, 2, 0] },
  { build: 0, hair: 3, outfit: 3, colors: [1, 4, 5, 1, 3] },
  { build: 0, hair: 2, outfit: 4, colors: [2, 0, 3, 0, 1] },
  { build: 1, hair: 2, outfit: 5, colors: [0, 3, 7, 2, 4] },
];
