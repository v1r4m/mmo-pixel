/** 색만 다른 가구. 바탕이 되는 가구의 그림에서 천과 칠의 색을 바꾼다. 아이콘도 같은 표를 쓴다 */
import type { FurnitureVariant } from '@caravan/shared';
import { VARIANTS } from '@caravan/shared';
import type { Ramp } from '../kit/pixelcore.ts';
import { RAMPS as R } from '../ramps.ts';

const DYES: Readonly<Record<FurnitureVariant, readonly (readonly [from: Ramp, to: Ramp])[]>> = {
  // 자주색 천에 청록 방석
  sofaPlum: [
    [R.paint, R.signPlum],
    [R.sun, R.paint],
  ],
  // 빛바랜 이불과 노란 고양이.
  bedFaded: [
    [R.tarpRed, R.tarpCream],
    [R.sun, R.tile],
    [R.leaf, R.shutter],
    [R.signPlum, R.tile],
    [R.zinc, R.sun],
  ],
  fridgeGreen: [[R.tile, R.paint]],
  armchairCream: [[R.leaf, R.tile]],
  // 푸른 유리 갓과 쇠기둥
  lampBlue: [
    [R.lit, R.paint],
    [R.sun, R.zinc],
  ],
  // 흰 칠을 한 서랍장
  cabinetMint: [
    [R.wood, R.tile],
    [R.sun, R.tile],
    [R.tarpRed, R.paint],
    [R.leaf, R.tile],
    [R.signNavy, R.paint],
  ],
};

export interface Dyed {
  readonly base: string;
  readonly dye: (ramp: Ramp) => Ramp;
}
/** 색만 다른 가구면 바탕의 이름과 색을 바꾸는 법 */
export function dyed(kind: string): Dyed | undefined {
  if (!Object.hasOwn(VARIANTS, kind)) return undefined;
  const variant = kind as FurnitureVariant;
  const table = new Map(DYES[variant]);
  return { base: VARIANTS[variant], dye: (ramp) => table.get(ramp) ?? ramp };
}
