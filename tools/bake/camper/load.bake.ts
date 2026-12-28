/** 지붕에 묶은 짐과 차양의 늘어진 단. 짐은 한 장에 나란히 놓고, 화면에서 깊이로 겹쳐 두께를 만든다 */
import { CAMPER, loadAt } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { COATS, RAMPS as R } from '../ramps.ts';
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
  // 받침다리로 비스듬히 세운 태양판. 한 장은 칸이 깨졌다
  solar(x, y) {
    if (y < 5)
      return x === 6 || x === 7 || x === 32 || x === 33 ? { ramp: R.steel, step: 5, rough: 0.4 } : null;
    if (x < 1 || x > 38 || y > 24) return null;
    if (x < 3 || x > 36 || y < 7 || y > 22 || x === 19 || x === 20)
      return { ramp: R.zinc, step: y > 22 ? 7 : 5, height: 3, rough: 0.35 };
    const [cx, cy] = [Math.floor((x - 3) / 4), Math.floor((y - 7) / 4)];
    const line = (x - 3) % 4 === 3 || (y - 7) % 4 === 3;
    const dead = cx === 6 && cy === 1;
    if (dead) return { ramp: R.frame, step: (x + y) % 3 ? 1 : 3, height: -2, rough: 0.9 };
    return {
      ramp: COATS.navy,
      step: line ? 5 : f.hash(cx, cy, 21) > 0.6 ? 4 : 3,
      height: line ? 1 : 0,
      rough: 0.5,
    };
  },
  // 옆으로 세워 묶은 자전거
  bike(x, y) {
    const seg = (ax: number, ay: number, bx: number, by: number, r = 0.9): boolean => {
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - ax - dx * t, y - ay - dy * t) < r;
    };
    if (seg(13, 22, 18, 22, 1.2)) return { ramp: R.wood, step: 3, height: 3, rough: 0.8 };
    if (seg(27, 23, 31, 24) || seg(31, 24, 32, 22)) return { ramp: R.steel, step: 6, height: 2, rough: 0.4 };
    if (
      seg(8, 8, 15, 20) ||
      seg(15, 20, 19, 8) ||
      seg(8, 8, 19, 8) ||
      seg(19, 8, 28, 19) ||
      seg(15, 18, 28, 19) ||
      seg(31, 8, 27, 23)
    )
      return { ramp: R.tarpRed, step: 6, height: 3, rough: 0.35 };
    for (const cx of [8, 31]) {
      const r = Math.hypot(x - cx, y - 8);
      if (r < 1.6) return { ramp: R.steel, step: 6, height: 2, rough: 0.4 };
      if (r <= 8.2 && r > 6.4) return { ramp: R.frame, step: r > 7.3 ? 2 : 6, rough: 0.8 };
      if (r <= 6.4 && (x === cx || y === 8)) return { ramp: R.steel, step: 5, rough: 0.4 };
    }
    return null;
  },
  // 나란히 세운 파란 물통 둘. 흰 마개와 손잡이 구멍
  drum(x, y) {
    const [lx, second] = x < 18 ? [x - 2, false] : [x - 19, true];
    if (lx < 0 || lx > 14) return null;
    if (y > 17)
      return y < 21 && lx > 1 && lx < 6 ? { ramp: R.tile, step: y === 20 ? 8 : 6, rough: 0.4 } : null;
    const slope = Math.max(0, y - 14);
    if (lx < slope || lx > 14 - Math.floor(slope / 2)) return null;
    if (y > 11 && y < 15 && lx > 7 && lx < 12) return { ramp: R.frame, step: 1, height: -3, rough: 0.9 };
    const label = second && y > 3 && y < 8 && lx > 3 && lx < 11;
    if (label) return { ramp: R.tile, step: y === 5 && lx < 9 && lx > 4 ? 3 : 6, height: 1, rough: 0.8 };
    const rib = y === 2 || y === 9;
    const edge = lx === 0 || lx === 14 || y === 0;
    return { ramp: COATS.sky, step: BODY + (rib ? 2 : 0) - (edge ? 1 : 0), height: rib ? 2 : 0, rough: 0.5 };
  },
  // 돌돌 만 담요와 돗자리. 끝이 보이게 쌓았다
  mats(x, y) {
    const rolls = [
      [7, 6.5, R.leaf],
      [20, 6.5, COATS.mustard],
      [13.5, 17, COATS.plum],
    ] as const;
    for (const [cx, cy, ramp] of rolls) {
      const [dx, dy] = [x - cx, y - cy];
      const r = Math.hypot(dx, dy);
      if (r > 6.5) continue;
      const coil = (r + Math.atan2(dy, dx) / Math.PI + 6) % 2.4 < 0.9;
      return { ramp, step: r < 1.4 ? 2 : coil ? 3 : 6, height: coil ? -3 : 2, rough: 0.95 };
    }
    return null;
  },
};

const NAMES = Object.keys(CAMPER.load) as (keyof typeof CAMPER.load)[];
const wide = NAMES.reduce((sum, name) => sum + CAMPER.load[name], 0);

const AWNING = [128, 64] as const;
type Cloth = Pick<Coated, 'zone' | 'ramp'>;
const DYED: Cloth = { zone: 2, ramp: R.sun };
const PALE: Cloth = { zone: 1, ramp: R.tarpCream };
type Pattern = (u: number, v: number) => Cloth;
/** 민무늬에 밝은 단 */
const PLAIN_CLOTH: Pattern = (_, v) => (v >= 54 || v === 50 || v === 51 ? PALE : DYED);
/** 헌 천을 이어 붙인 것 */
/** 조각마다 바랜 정도가 다르다 */
const PATCHED: Pattern = (u, v) => {
  const row = Math.min(2, Math.floor(v / 18));
  const patch = Math.floor((u + row * 7) / 16) % 8;
  return f.hash(patch, row, 31) > 0.55 ? PALE : DYED;
};
/** 천의 무늬들. 차례는 `Exterior.awning`에서 1을 뺀 것이다. 색은 차의 칠을 따른다 */
const CLOTHS: readonly Pattern[] = [
  // 줄무늬
  (u) => (Math.floor(u / 8) % 2 ? PALE : DYED),
  PLAIN_CLOTH,
  // 넓은 줄
  (u) => (Math.floor((u + 12) / 24) % 2 ? PALE : DYED),
  // 물방울
  (u, v) => {
    const row = Math.floor(v / 8);
    const [x, y] = [((u + (row % 2) * 8) % 16) - 7.5, (v % 8) - 3.5];
    return v < 54 && Math.hypot(x, y) < 2.8 ? PALE : DYED;
  },
  PATCHED,
];

/** 위 54줄은 천, 아래 10줄은 물결 모양 단 */
function awning(u: number, v: number, cloth: Pattern): Coated | null {
  const band = Math.floor(u / 8);
  // 기운 자리와 뜯긴 자리는 천마다 다르다
  const which = CLOTHS.indexOf(cloth);
  const [mended, torn] = [[70, 22, 96, 40, 84][which] ?? 70, [3, 11, 5, 13, 2][which]];
  const { zone, ramp } = cloth(u, v) as Required<Cloth>;
  if (v >= 54) {
    const lu = u % 8;
    // 끝이 둥근 단. 한 조각은 반쯤 뜯겨 나갔다
    const lv = v - 54 + (band === torn ? 4 : 0);
    const corner = Math.min(lu, 7 - lu);
    if (lv > 9 || (lv > 7 && corner < lv - 7)) return null;
    return { zone, ramp, step: BODY + (v === 54 ? -1 : 1), height: v === 54 ? -2 : 1, rough: 0.8 };
  }
  // 폭을 이어 붙인 솔기. 조각천은 조각마다 바늘땀이 보인다
  const seam = cloth(u - 1, v).zone !== zone || cloth(u, v - 1).zone !== zone;
  const stitch = cloth === PATCHED ? seam && (u + v) % 4 < 3 : cloth === PLAIN_CLOTH && u % 32 === 0;
  const stain = f.patches(u, v, 32, 7);
  const mu = u - mended;
  const mend = mu > 0 && mu < 14 && v > 14 && v < 26;
  if (mend)
    return {
      ramp: R.signOlive,
      step: mu === 1 || mu === 13 || v === 15 || v === 25 ? 6 : 4,
      height: 2,
      rough: 0.9,
    };
  return {
    zone,
    ramp,
    step: BODY + 1 - (stain > 0.6 ? 1 : 0) - (stitch ? 2 : 0),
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
  ...CLOTHS.flatMap((cloth, i) => {
    const id = i ? `awning-${i + 1}` : 'awning';
    const at = (u: number, v: number): Coated | null => awning(u, v, cloth);
    return [
      defineAsset({
        id: `camper/${id}`,
        size: AWNING,
        maps: { relief: 0.4 },
        paint: (pb, rough) => paintTile(pb, rough, at),
      }),
      coatOf(id, AWNING, at),
    ];
  }),
];
