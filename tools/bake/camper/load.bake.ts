/** 지붕에 묶은 짐과 차양의 늘어진 단. 짐은 한 장에 나란히 놓고, 화면에서 깊이로 겹쳐 두께를 만든다 */
import { CAMPER, loadAt } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';
import type { Coated } from './body.bake.ts';
import { coatOf } from './body.bake.ts';

const f = createField(256, 256, 43);
const H = CAMPER.loadHeight;
/** x는 물건의 왼쪽, y는 바닥에서 잰다 */
type Draw = (x: number, y: number) => Texel | null;
const BODY = 4;

const rope = (): Texel => ({ ramp: R.wood, step: 7, height: 4, rough: 0.9 });

const ITEMS: Readonly<Record<keyof typeof CAMPER.load, Draw>> = {
  crate(x, y) {
    if (x < 1 || x > 26 || y > 17) return null;
    const post = x < 4 || x > 23;
    const gap = y % 6 === 5;
    if (gap && !post) return { ramp: R.wood, step: 0, height: -4, rough: 1 };
    const id = f.hash(Math.floor(y / 6), post ? 1 : 0, 3);
    return {
      ramp: R.wood,
      step: BODY + (post ? 1 : 0) + (id > 0.6 ? 1 : id < 0.3 ? -1 : 0),
      height: post ? 2 : 0,
      rough: 0.9,
    };
  },
  // 방수포로 둥글게 덮고 끈으로 묶은 더미. 자락이 바닥에 끌린다
  bundle(x, y) {
    const top = 17 - ((x - 19.5) / 8.4) ** 2 - ((x - 19.5) / 14.5) ** 6 + (x > 20 ? 1 : 0);
    const flap = f.hash(x >> 2, 0, 8) > 0.45;
    if (x < 1 || x > 38 || y > Math.max(top, 3) || (y < 2 && !flap)) return null;
    if (x === 10 || x === 11 || x === 28 || x === 29 || y === 8) return rope();
    const lean = x + y * 0.6;
    const crease = Math.abs((lean % 9) - 4.5) < 0.7 && f.hash(Math.floor(lean / 9), y >> 3, 9) > 0.35;
    return {
      ramp: R.paint,
      step: BODY + (crease ? -2 : y > top - 2 ? 2 : 1),
      height: crease ? -3 : 1,
      rough: 0.6,
    };
  },
  tire(x, y) {
    const r = Math.hypot(x - 11.5, y - 11);
    if (r > 11 || r < 5.4) return null;
    const tread = Math.floor((Math.atan2(y - 11, x - 11.5) / Math.PI) * 14) % 2 === 0;
    const step = r > 9.6 ? (tread ? 2 : 5) : r > 6.6 ? 3 : 5;
    return { ramp: R.frame, step, height: r > 9.6 ? 0 : 2, rough: 0.95 };
  },
  // 뚜껑이 흰 얼음 상자
  cooler(x, y) {
    if (x < 1 || x > 24 || y > 14) return null;
    if (y >= 10) return { ramp: R.tile, step: y === 10 ? 3 : 5, height: y === 10 ? -2 : 2, rough: 0.4 };
    if (y >= 6 && y <= 7 && x >= 9 && x <= 16) return { ramp: R.tile, step: 6, height: 3, rough: 0.4 };
    return { ramp: R.signNavy, step: BODY + (x < 3 || x > 22 ? 1 : 2), rough: 0.5 };
  },
  can(x, y) {
    const handle = y >= 17 && y <= 20 && x >= 4 && x <= 11 && !(y < 20 && x > 5 && x < 10);
    if (handle) return { ramp: R.tarpRed, step: BODY - 1, height: 1, rough: 0.5 };
    if (x < 2 || x > 13 || y > 16) return null;
    const cross = Math.abs(Math.abs(x - 7.5) - Math.abs(y - 8)) < 1;
    return {
      ramp: R.tarpRed,
      step: BODY + (cross ? 2 : x < 3 || x > 12 ? -1 : 0),
      height: cross ? 3 : 0,
      rough: 0.45,
    };
  },
  // 물통에 심은 풀
  plant(x, y) {
    if (y < 9 && x >= 6 && x <= 21)
      return { ramp: R.zinc, step: y === 8 ? 6 : y === 3 ? 3 : 4, height: y === 8 ? 3 : 0, rough: 0.45 };
    const clumps = [
      [9, 14, 5.5],
      [16, 18, 6.5],
      [21, 13, 4.6],
      [13, 23, 4],
    ] as const;
    const at = clumps.findIndex(
      ([cx, cy, r]) => Math.hypot(x - cx, y - cy) + (f.hash(x >> 1, y >> 1, 5) - 0.5) * 3.4 < r,
    );
    if (y < 9 || at < 0) return null;
    const leaf = f.hash(x >> 1, y >> 1, 6);
    return {
      ramp: R.leaf,
      step: BODY + (at % 2) + (leaf > 0.72 ? 1 : leaf < 0.3 ? -2 : 0),
      height: leaf * 4 - 2,
      rough: 0.8,
    };
  },
  trunk(x, y) {
    if (y >= 13 && y <= 15 && x >= 9 && x <= 14 && (y === 15 || x === 9 || x === 14))
      return { ramp: R.steel, step: 5, height: 2, rough: 0.4 };
    if (x < 1 || x > 22 || y > 12) return null;
    const strap = x === 5 || x === 6 || x === 17 || x === 18;
    const corner = Math.min(x - 1, 22 - x) + Math.min(y, 12 - y) < 2;
    if (corner) return { ramp: R.zinc, step: 6, height: 3, rough: 0.35 };
    return strap
      ? { ramp: R.wood, step: 3, height: 3, rough: 0.7 }
      : { ramp: R.signPlum, step: BODY + (y === 7 ? -3 : 1), height: y === 7 ? -3 : 0, rough: 0.6 };
  },
  dish(x, y) {
    if (y < 14) return x === 7 || x === 8 ? { ramp: R.steel, step: 5, height: 1, rough: 0.4 } : null;
    // 비스듬히 하늘을 보는 접시와 앞으로 뻗은 수신부
    const r = Math.hypot((x + 0.5 - 8) * 1.1 + (y - 21) * 0.25, y + 0.5 - 22);
    if ((x === y - 13 || x === y - 14) && x > 7 && x < 13)
      return { ramp: R.tarpRed, step: 6, height: 4, rough: 0.4 };
    if (r > 8) return null;
    return { ramp: R.tile, step: r > 6.6 ? 8 : 5, height: r > 6.6 ? 3 : r / 2 - 2, rough: 0.4 };
  },
};

const NAMES = Object.keys(CAMPER.load) as (keyof typeof CAMPER.load)[];
const wide = NAMES.reduce((sum, name) => sum + CAMPER.load[name], 0);

const AWNING = [128, 64] as const;
/** 위 54줄은 천, 아래 10줄은 물결 모양 단 */
function awning(u: number, v: number): Coated | null {
  const band = Math.floor(u / 8);
  const ramp = band % 2 ? R.tarpCream : R.sun;
  const zone = band % 2 ? 1 : 2;
  if (v >= 54) {
    const lu = u % 8;
    // 단은 띠마다 길이가 조금씩 다르고, 한 조각은 뜯겨 나갔다
    const lv = v - 54 + Math.floor(f.hash(band, 0, 10) * 3) + (band === 9 ? 3 : 0);
    if (lv > 9 || (lv > 5 && Math.hypot(lu - 3.5, lv - 5) > 4)) return null;
    return { zone, ramp, step: BODY + (v === 54 ? -1 : 1), height: v === 54 ? -2 : 1, rough: 0.8 };
  }
  const stain = f.patches(u, v, 32, 7);
  const mend = u > 70 && u < 84 && v > 14 && v < 26;
  if (mend)
    return {
      ramp: R.signOlive,
      step: u === 71 || u === 83 || v === 15 || v === 25 ? 6 : 4,
      height: 2,
      rough: 0.9,
    };
  return {
    zone,
    ramp,
    step: BODY + 1 - (stain > 0.6 ? 1 : 0),
    height: Math.sin(u / 5 + Math.sin(u / 17) * 2) * (1 + v / 12),
    rough: 0.8,
  };
}

export default [
  defineAsset({
    id: 'camper/load',
    size: [wide, H],
    paint(pb, rough) {
      paintTile(pb, rough, (u, v) => {
        const name = NAMES.findLast((item) => loadAt(item) <= u);
        return name ? ITEMS[name](u - loadAt(name), H - 1 - v) : null;
      });
    },
  }),
  defineAsset({
    id: 'camper/awning',
    size: AWNING,
    maps: { relief: 0.4 },
    paint: (pb, rough) => paintTile(pb, rough, awning),
  }),
  coatOf('awning', AWNING, awning),
];
