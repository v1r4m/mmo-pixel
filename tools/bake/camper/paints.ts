/** 가구를 칠하는 도구: 나무, 천, 문짝처럼 여러 가구가 함께 쓰는 것 */
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { createField } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

export const BODY = 4;
export const f = createField(256, 256, 53);

export type Size = readonly [w: number, h: number, d: number];
/** 앞면은 (x, y), 윗면은 (x, 앞에서 뒤로 z), 옆면은 (앞에서 뒤로 z, y). 자리는 왼쪽 아래에서 잰다 */
export type Paint = (a: number, b: number, size: Size) => Texel | null;
export interface Faces {
  readonly front: Paint;
  readonly top?: Paint;
  readonly side?: Paint;
  readonly back?: Paint;
}

export const box = (a: number, b: number, w: number, h: number, x = 0, y = 0): number =>
  Math.min(a - x, x + w - 1 - a, b - y, y + h - 1 - b);

export const wood = (a: number, b: number, tone = 0, salt = 1): Texel => {
  const grain = f.hash(Math.floor((a + b * 5) / 9), b, salt);
  return { ramp: R.wood, step: BODY + tone + (grain > 0.82 ? -1 : 0), rough: 0.7 };
};
/** 가장자리가 밝고 틈이 어두운 문짝 */
export const panel = (edge: number, ramp: Ramp, tone = 0, rough = 0.6): Texel =>
  edge < 0
    ? { ramp, step: 1, height: -3, rough: 0.9 }
    : { ramp, step: BODY + tone + (edge === 0 ? 1 : 0), height: edge === 0 ? 2 : 0, rough };
export const cloth = (ramp: Ramp, a: number, b: number, tone = 0): Texel => ({
  ramp,
  step: BODY + 1 + tone + (f.patches(a, b, 32, 6) > 0.6 ? -1 : 0),
  height: f.patches(a, b, 16, 7) * 4 - 2,
  rough: 0.95,
});
/** 골진 천. 세로 골과 솔기만으로 천임을 알린다. 얼룩은 돌로 보인다 */
export const cord = (ramp: Ramp, a: number, tone = 0): Texel => ({
  ramp,
  step: BODY + 1 + tone - (a % 3 === 0 ? 1 : 0),
  height: a % 3 === 0 ? -2 : 1,
  rough: 1,
});
/** 솜을 넣고 가로로 누빈 천. 칸마다 가운데가 부풀어 있다 */
export const quilted = (ramp: Ramp, b: number): Texel => {
  const at = b % 7;
  return { ramp, step: [4, 5, 6, 7, 6, 6, 5][at] ?? 5, height: [-3, 0, 2, 3, 2, 1, 0][at] ?? 0, rough: 0.95 };
};
export const plainSide =
  (ramp: Ramp, tone = -1, rough = 0.7): Paint =>
  (a, b, [, h, d]) => ({ ramp, step: BODY + tone + (box(a, b, d, h) === 0 ? 1 : 0), rough });

/** 벽에 붙여 두던 뒷면: 테를 두른 판과 못 자국 */
export const board =
  (ramp: Ramp, tone = -1): Paint =>
  (x, y, [w, h]) => {
    const edge = box(x, y, w, h);
    if (edge === 0) return { ramp, step: BODY + tone + 1, height: 2, rough: 0.7 };
    const nail = edge === 2 && (x === 2 || x === w - 3) && y % 12 === 4;
    if (nail) return { ramp: R.zinc, step: 6, height: 1, rough: 0.4 };
    const grain = ramp === R.wood && f.hash(Math.floor((y + x * 5) / 9), x, 31) > 0.8;
    return { ramp, step: BODY + tone - (edge === 1 ? 2 : grain ? 1 : 0), height: -1, rough: 0.8 };
  };
