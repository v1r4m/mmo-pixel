/** 배달 드론. 옆모습 56 × 30텍셀. `drone-1`, `drone-2`는 번갈아 보이는 날개 */
import type { Asset } from '../kit/asset.ts';
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { paintTile } from '../kit/tile.ts';
import { RAMPS as R, REGIONS } from '../ramps.ts';

const size = [56, 30] as const;
const [CX, HUB] = [28, 7];
const { neon, warm } = REGIONS['neon-shallows'];
const inside = (u: number, v: number, x: number, y: number, w: number, h: number): boolean =>
  u >= x && u < x + w && v >= y && v < y + h;

function body(u: number, v: number): Texel | null {
  const steel = (step: number, height = 0): Texel => ({ ramp: R.steel, step, height, rough: 0.45 });
  // 짐: 끈으로 묶은 상자. 옆구리에 테이프
  if (inside(u, v, 19, 17, 18, 11)) {
    const edge = u === 19 || u === 36 || v === 27;
    if (u === 27 || u === 28) return { ramp: R.tarpRed, step: 5, height: 1, rough: 0.7 };
    return { ramp: R.wood, step: v === 17 ? 6 : edge ? 3 : 5, height: edge ? -1 : 0, rough: 0.9 };
  }
  if (inside(u, v, 21, 15, 2, 2) || inside(u, v, 33, 15, 2, 2)) return steel(2);
  // 몸통: 모서리를 깎은 납작한 껍데기, 앞(오른쪽)에 눈
  const cut = Math.max(0, 11 - v) + Math.max(0, v - 13);
  if (inside(u, v, 16 + cut, 9, 25 - cut * 2, 6)) {
    if (inside(u, v, 35, 11, 3, 2)) return { ramp: R.frame, step: 2, rough: 0.1 };
    return { ramp: R.shutter, step: v < 11 ? 6 : v > 13 ? 3 : 5, height: 14 - v, rough: 0.4 };
  }
  // 팔과 모터
  if (v === 10 && Math.abs(u - CX) < 21) return steel(4, 1);
  if (v === 11 && Math.abs(u - CX) < 21) return steel(2);
  for (const x of [CX - 20, CX + 20])
    if (inside(u, v, x - 2, HUB + 1, 4, 6)) return steel(v === HUB + 1 ? 6 : 3);
  return null;
}

const blades =
  (reach: readonly [number, number]) =>
  (u: number, v: number): Texel | null => {
    if (v !== HUB) return null;
    const hit = [CX - 20, CX + 20].some((x) => u >= x - reach[0] && u < x + reach[1]);
    return hit ? { ramp: R.steel, step: 7, rough: 0.5 } : null;
  };

const piece = (id: string, at: (u: number, v: number) => Texel | null, lamps = false): Asset =>
  defineAsset({
    id,
    size,
    paint(pb, rough, light) {
      paintTile(pb, rough, at);
      if (!lamps) return;
      const glow = (x: number, y: number, w: number, h: number, color: number): void => {
        for (let v = y; v < y + h; v++) {
          for (let u = x; u < x + w; u++) {
            light.set([color >> 16, (color >> 8) & 255, color & 255], (v * size[0] + u) * 3);
          }
        }
      };
      glow(36, 11, 2, 2, neon[1]);
      glow(CX - 21, 12, 2, 1, neon[0]);
      glow(24, 14, 9, 1, warm);
    },
  });

export default [
  piece('fx/drone', body, true),
  piece('fx/drone-1', blades([8, 8])),
  piece('fx/drone-2', blades([3, 4])),
];
