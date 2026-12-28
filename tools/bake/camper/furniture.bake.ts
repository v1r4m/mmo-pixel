/** 가구와 붙박이. 부분마다 앞면, 윗면, 옆면을 한 장에 모은다. 자리는 shared/furniture.ts가 정한다 */
import { FURNITURE_PARTS, FURNITURE_SHEET_HEIGHT, FURNITURE_SHEET_WIDTH } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const BODY = 4;
const f = createField(256, 256, 53);

type Size = readonly [w: number, h: number, d: number];
/** 앞면은 (x, y), 윗면은 (x, 앞에서 뒤로 z), 옆면은 (앞에서 뒤로 z, y). 자리는 왼쪽 아래에서 잰다 */
type Paint = (a: number, b: number, size: Size) => Texel | null;
interface Faces {
  readonly front: Paint;
  readonly top?: Paint;
  readonly side?: Paint;
}

const box = (a: number, b: number, w: number, h: number, x = 0, y = 0): number =>
  Math.min(a - x, x + w - 1 - a, b - y, y + h - 1 - b);

const wood = (a: number, b: number, tone = 0, salt = 1): Texel => {
  const grain = f.hash(Math.floor((a + b * 5) / 9), b, salt);
  return { ramp: R.wood, step: BODY + tone + (grain > 0.82 ? -1 : 0), rough: 0.7 };
};
/** 가장자리가 밝고 틈이 어두운 문짝 */
const panel = (edge: number, ramp: Ramp, tone = 0, rough = 0.6): Texel =>
  edge < 0
    ? { ramp, step: 1, height: -3, rough: 0.9 }
    : { ramp, step: BODY + tone + (edge === 0 ? 1 : 0), height: edge === 0 ? 2 : 0, rough };
const cloth = (ramp: Ramp, a: number, b: number, tone = 0): Texel => ({
  ramp,
  step: BODY + 1 + tone + (f.patches(a, b, 32, 6) > 0.6 ? -1 : 0),
  height: f.patches(a, b, 16, 7) * 4 - 2,
  rough: 0.95,
});
/** 골진 천. 세로 골과 솔기만으로 천임을 알린다. 얼룩은 돌로 보인다 */
const cord = (ramp: Ramp, a: number, tone = 0): Texel => ({
  ramp,
  step: BODY + 1 + tone - (a % 3 === 0 ? 1 : 0),
  height: a % 3 === 0 ? -2 : 1,
  rough: 1,
});
/** 솜을 넣고 가로로 누빈 천. 칸마다 가운데가 부풀어 있다 */
const quilted = (ramp: Ramp, b: number): Texel => {
  const at = b % 7;
  return { ramp, step: [4, 5, 6, 7, 6, 6, 5][at] ?? 5, height: [-3, 0, 2, 3, 2, 1, 0][at] ?? 0, rough: 0.95 };
};
const plainSide =
  (ramp: Ramp, tone = -1, rough = 0.7): Paint =>
  (a, b, [, h, d]) => ({ ramp, step: BODY + tone + (box(a, b, d, h) === 0 ? 1 : 0), rough });

/** 조각보: 여섯 가지 천을 이어 붙였다 */
const PATCHES = [R.tarpRed, R.sun, R.tarpCream, R.paint, R.signPlum, R.leaf];
function patchwork(a: number, b: number): Texel {
  const [i, j] = [Math.floor(a / 9), Math.floor(b / 9)];
  const ramp = PATCHES[Math.floor(f.hash(i, j, 2) * PATCHES.length)] ?? R.tarpRed;
  const [la, lb] = [a % 9, b % 9];
  if (la === 0 || lb === 0) return { ramp, step: 3, height: -2, rough: 1 };
  const dot = f.hash(i, j, 3) > 0.55 && la % 4 === 2 && lb % 4 === 2;
  return { ramp, step: BODY + 1 + (dot ? 2 : 0), height: 2, rough: 0.95 };
}

const kettle: Paint = (x, y) => {
  const r = Math.hypot((x - 8) * 0.95, (y - 4) * 1.15);
  const spout = y >= 4 && y <= 8 && x - 12 === Math.floor((y - 3) / 2);
  const handle = Math.abs(Math.hypot(x - 8, y - 8) - 4.4) < 0.7 && y > 8;
  if (handle) return { ramp: R.frame, step: 3, height: 2, rough: 0.6 };
  if ((r < 5.6 && y < 9) || spout)
    return { ramp: R.tarpRed, step: y > 6 ? 7 : x < 5 ? 6 : x > 11 ? 3 : 5, height: 3, rough: 0.25 };
  return y === 9 && x >= 7 && x <= 8 ? { ramp: R.sun, step: 7, rough: 0.4 } : null;
};
/** 병, 양념통, 화분 */
const jars: Paint = (x, y) => {
  if (x >= 1 && x <= 4 && (y < 8 || (y < 12 && x >= 2 && x <= 3)))
    return { ramp: R.leaf, step: x === 2 ? 7 : 4, height: 2, rough: 0.15 };
  if (x >= 6 && x <= 10 && y < 6)
    return { ramp: y >= 5 ? R.wood : R.tile, step: y >= 5 ? 5 : x === 7 ? 7 : 5, height: 2, rough: 0.2 };
  if (x >= 12 && x <= 16 && y < 4) return { ramp: R.sun, step: y === 3 ? 6 : 4, height: 2, rough: 0.8 };
  const leaf = Math.hypot(x - 14, (y - 8) * 0.8) < 3.6 && y >= 4 && f.hash(x, y, 8) > 0.22;
  return leaf ? { ramp: R.leaf, step: x < 14 ? 6 : 4, height: 1, rough: 0.8 } : null;
};
const cat: Paint = (x, y) => {
  // 몸을 말고 자는 고양이. 꼬리가 코끝까지 온다
  const body = Math.hypot((x - 11) / 8, (y - 1) / 7.2) < 1;
  const head = Math.hypot(x - 4.5, (y - 3.6) * 1.05) < 3.9;
  const ear = (x === 2 || x === 6) && y >= 7 && y <= 8;
  const tail = y < 2 && x > 3 && x < 17;
  if (!body && !head && !ear && !tail) return null;
  if (y === 3 && (x === 3 || x === 5)) return { ramp: R.frame, step: 0, rough: 0.9 };
  // 줄무늬 이불 위에서 보이도록 밝은 회색이다. 밑에는 눌린 그늘
  if (y === 0) return { ramp: R.frame, step: 1, rough: 1 };
  if (tail || (head && y < 3)) return { ramp: R.tarpCream, step: 8, height: 2, rough: 1 };
  const stripe = body && !head && (x + Math.floor(y / 2)) % 4 === 0;
  return { ramp: R.zinc, step: stripe ? 3 : y > 5 ? 8 : 6, height: 2, rough: 1 };
};

const books: Paint = (x, y, [w, h]) => {
  if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) return { ...wood(x, y, 1), height: 3 };
  const [tier, up] = [Math.floor((y - 2) / 18), (y - 2) % 18];
  if (up >= 16) return { ramp: R.wood, step: up === 17 ? 3 : 6, height: 3, rough: 0.7 };
  const inner = x - 2;
  // 가운데 칸에는 상자, 나머지에는 책
  if (tier === 1 && inner >= 10) {
    const edge = box(inner, up, 9, 9, 10, 0);
    if (edge >= 0)
      return {
        ramp: R.sun,
        step: edge === 0 ? 3 : up > 3 && up < 6 && inner > 12 && inner < 16 ? 7 : 5,
        rough: 0.9,
      };
  } else {
    const slot = inner >> 1;
    const wide = f.hash(slot >> 1, tier, 12) > 0.5 ? slot >> 1 : slot + 40;
    const tall = 9 + Math.floor(f.hash(wide, tier, 13) * 6);
    const gone = f.hash(wide, tier, 14) > 0.9;
    if (up < tall && !gone) {
      const ramp = [R.tarpRed, R.paint, R.signNavy, R.sun, R.tarpCream, R.leaf][
        Math.floor(f.hash(wide, tier, 15) * 6)
      ];
      const band = up === tall - 3 || up === 2;
      return { ramp: ramp ?? R.paint, step: band ? 7 : inner % 2 ? 5 : 4, height: 1, rough: 0.8 };
    }
  }
  return { ramp: R.wood, step: 1, height: -5, rough: 1 };
};

const FACES: Readonly<Record<string, Faces>> = {
  'bed.head': {
    front: (x, y) => wood(x, y, 1),
    top: (x, z) => wood(z, x, 2),
    side: (z, y, [, h, d]) => {
      const edge = box(z, y, d - 8, 12, 4, h - 16);
      return edge === 0 ? { ramp: R.wood, step: 2, height: -3, rough: 0.8 } : wood(z, y, edge > 0 ? 0 : 1);
    },
  },
  'bed.frame': {
    // 침대 밑 서랍 세 개
    front(x, y, [, h]) {
      const lx = x % 23;
      if (y === h - 1) return wood(x, y, 2);
      const edge = box(lx, y, 21, h - 3, 1, 1);
      if (edge > 1 && y >= 4 && y <= 5 && lx >= 9 && lx <= 13)
        return { ramp: R.zinc, step: y === 5 ? 7 : 3, height: 4, rough: 0.3 };
      return panel(edge, R.wood);
    },
    side: plainSide(R.wood),
  },
  'bed.quilt': {
    front: (x, y) => (y === 0 && f.hash(x >> 1, 0, 4) > 0.5 ? null : patchwork(x + 5, y + 54)),
    top(x, z, [, , d]) {
      // 머리맡의 베개 둘과 접어 넘긴 자락
      for (const low of [4, 21]) {
        const edge = box(x, z, 13, 15, 2, low);
        if (edge >= 0 && !(edge === 0 && (x === 2 || x === 14) && (z === low || z === low + 14)))
          return {
            ...cloth(low === 4 ? R.tarpCream : R.sun, x, z, edge < 2 ? 0 : 1),
            height: edge < 2 ? 0 : 4,
          };
      }
      if (x < 19) return cloth(R.tile, x, z, 0);
      if (x < 24) return { ...cloth(R.tarpCream, x, z, x === 23 ? -2 : 1), height: 3 };
      const crease = Math.abs(((x + z * 0.7) % 31) - 15) < 0.8 && f.hash(x >> 3, z >> 3, 5) > 0.4;
      const texel = patchwork(x + 5, z + 4 + (d % 2));
      return crease ? { ...texel, step: texel.step - 2 } : texel;
    },
    side: (z, y) => patchwork(z + 60, y + 30),
  },
  'bed.cat': { front: cat },
  'shelf.case': { front: books, top: (x, z) => wood(x, z, 2), side: plainSide(R.wood, 0) },
  'globe.ball': {
    front(x, y) {
      const r = Math.hypot(x - 7.5, y - 8);
      if (r < 5.2) {
        const land = f.noise(x * 4 + 9, y * 4, 16, 16, 16) > 0.52;
        return { ramp: land ? R.leaf : R.paint, step: x < 7 && y > 8 ? 7 : 5, height: 3, rough: 0.35 };
      }
      if (r < 6.6 && x > 7) return { ramp: R.sun, step: 6, height: 1, rough: 0.4 };
      return (y < 1 && x >= 4 && x <= 11) || (y < 3 && x >= 7 && x <= 8)
        ? { ramp: R.wood, step: 3, rough: 0.6 }
        : null;
    },
  },
  'stove.base': {
    front(x, y, [, h]) {
      // 왼쪽은 화덕, 오른쪽은 수납장. 화덕 문 안에 불씨가 보인다
      if (x < 24) {
        const mouth = box(x, y, 16, 9, 4, 6);
        if (mouth > 0) {
          const ember = y < 9 + Math.floor(f.hash(x >> 1, 0, 17) * 4);
          return ember
            ? { ramp: R.lit, step: y < 9 ? 7 : 5, rough: 0.8, glow: y < 9 ? 0.85 : 0.55 }
            : { ramp: R.frame, step: 1, rough: 0.9 };
        }
        if (mouth === 0) return { ramp: R.zinc, step: 6, height: 3, rough: 0.35 };
        const knob = y >= 19 && y <= 21 && x >= 4 && x < 20 && (x - 4) % 5 < 3;
        if (knob) return { ramp: R.zinc, step: y === 21 ? 8 : 5, height: 5, rough: 0.3 };
        return { ramp: R.frame, step: y === h - 1 || x === 23 ? 2 : 5, height: 0, rough: 0.55 };
      }
      const lx = (x - 24) % 16;
      if (y < 2) return { ramp: R.frame, step: 1, height: -3, rough: 1 };
      const edge = box(lx, y, 15, h - 4, 0, 3);
      if (lx >= 11 && lx <= 12 && y >= 13 && y <= 18) return { ramp: R.zinc, step: 7, height: 4, rough: 0.3 };
      return panel(edge, R.paint, edge === 2 ? -1 : 1, 0.5);
    },
    side: plainSide(R.paint),
  },
  'stove.worktop': {
    front: (_x, y) => ({ ramp: R.wood, step: y === 2 ? 8 : 5, height: y === 2 ? 3 : 0, rough: 0.6 }),
    top(x, z) {
      for (const cx of [13, 6]) {
        const r = Math.hypot(x - cx * 1.2 + 0.5, z - (cx === 13 ? 16 : 8));
        if (r < 5)
          return { ramp: R.frame, step: r > 4 ? 6 : r > 2 ? 1 : 4, height: r > 4 ? 3 : 0, rough: 0.5 };
      }
      if (x < 24) return { ramp: R.zinc, step: BODY, rough: 0.35 };
      const sink = box(x, z, 15, 14, 28, 5);
      if (sink >= 0)
        return { ramp: R.zinc, step: sink === 0 ? 7 : sink < 3 ? 2 : 4, height: -2, rough: 0.25 };
      return wood(x, z, 2, 18);
    },
    side: (_z, y) => ({ ramp: R.wood, step: y === 2 ? 7 : 4, rough: 0.6 }),
  },
  'stove.kettle': { front: kettle },
  'stove.jars': { front: jars },
  'fridge.body': {
    front(x, y, [w, h]) {
      if (y < 3) return { ramp: R.frame, step: 1, height: -3, rough: 1 };
      if (y === 34) return { ramp: R.frame, step: 1, height: -4, rough: 0.9 };
      const upper = y > 34;
      const edge = upper ? box(x, y, w, h - 35, 0, 35) : box(x, y, w, 31, 0, 3);
      if (x >= 2 && x <= 3 && (upper ? y >= 37 && y <= 43 : y >= 22 && y <= 31))
        return { ramp: R.zinc, step: x === 2 ? 8 : 4, height: 5, rough: 0.2 };
      // 자석과 쪽지, 아이 그림 같은 것들
      const note = box(x, y, 7, 8, 10, 18);
      if (note >= 0)
        return { ramp: R.tarpCream, step: note > 0 && y % 2 === 0 && x < 15 ? 3 : 7, height: 1, rough: 0.9 };
      if (box(x, y, 3, 3, 7, 40) >= 0) return { ramp: R.tarpRed, step: 6, height: 2, rough: 0.4 };
      if (box(x, y, 4, 3, 14, 38) >= 0) return { ramp: R.sun, step: 6, height: 2, rough: 0.4 };
      const chip = f.patches(x, y, 16, 19) > 0.72;
      if (chip) return { ramp: R.rust, step: 4, height: -1, rough: 0.9 };
      return { ramp: R.tile, step: BODY + 1 + (edge === 0 ? 1 : 0), height: edge === 0 ? 0 : 2, rough: 0.35 };
    },
    top: (x, z, [w, , d]) => ({ ramp: R.tile, step: box(x, z, w, d) === 0 ? 7 : 5, rough: 0.5 }),
    side: plainSide(R.tile, 0, 0.4),
  },
  'radio.box': {
    front(x, y) {
      if (x === 13 && y >= 9) return { ramp: R.zinc, step: 7, height: 1, rough: 0.3 };
      const edge = box(x, y, 15, 9, 0, 0);
      if (edge < 0) return null;
      if (edge === 0) return { ramp: R.wood, step: 6, height: 2, rough: 0.5 };
      if (x < 8) return { ramp: R.wood, step: (x + y) % 2 ? 1 : 3, rough: 0.9 };
      if (y >= 5) return { ramp: R.lit, step: 7, rough: 0.3, glow: 0.6 };
      return { ramp: R.tarpCream, step: x % 3 === 1 ? 7 : 4, height: 1, rough: 0.5 };
    },
  },
  'lamp.pole': {
    front: (x) => ({ ramp: R.sun, step: x ? 3 : 6, rough: 0.35 }),
    side: plainSide(R.sun),
  },
  'lamp.shade': {
    front(x, y, [w]) {
      // 위가 좁은 갓
      const inset = Math.floor(y / 4);
      if (x < inset || x >= w - inset) return null;
      const seam = (x + 1) % 3 === 0;
      return { ramp: R.lit, step: y < 2 ? 8 : seam ? 6 : 7, rough: 0.8, glow: y < 2 ? 1 : seam ? 0.6 : 0.8 };
    },
    top: () => null,
    side: () => null,
  },
  'sofa.rest': {
    front(x, y, [w, h]) {
      if (y > h - 3 && (x < 1 || x > w - 2)) return null;
      if (x === 19 || x === 20) return cord(R.paint, 1, -3);
      if (y === 21 && (x === 9 || x === 30)) return { ramp: R.sun, step: 5, height: -4, rough: 0.8 };
      return cord(R.paint, x, y === h - 1 ? 2 : y === h - 2 ? 1 : y < 15 ? -1 : 0);
    },
    top: (x) => cord(R.paint, x, 2),
    side: (z) => cord(R.paint, z, -1),
  },
  'sofa.seat': {
    front(x, y) {
      if (y < 2)
        return x % 26 < 3
          ? { ramp: R.wood, step: 4, rough: 0.7 }
          : { ramp: R.wood, step: 0, height: -5, rough: 1 };
      return cord(R.paint, x, x === 15 || y === 6 ? -3 : y > 11 ? 2 : 0);
    },
    top: (x) => cord(R.paint, x, x === 15 ? -2 : 1),
    side: (z) => cord(R.paint, z, -1),
  },
  'cab.dash': {
    front(x, y) {
      if (y > 23) return { ramp: R.sun, step: y === 26 ? 7 : 5, height: 2, rough: 0.6 };
      // 장갑 넣는 칸과 흘러내린 지도
      const box1 = box(x, y, 10, 8, 2, 13);
      if (box1 >= 0)
        return x === 7 && y === 18
          ? { ramp: R.zinc, step: 8, height: 4, rough: 0.3 }
          : { ramp: R.steel, step: box1 === 0 ? 6 : 4, height: box1 === 0 ? 2 : 0, rough: 0.7 };
      if (x > 3 && x < 9 && y > 9 && y < 13) return { ramp: R.tarpCream, step: y % 2 ? 7 : 5, rough: 0.9 };
      return { ramp: R.steel, step: y % 5 === 0 ? 1 : 3, height: y % 5 === 0 ? -2 : 0, rough: 0.8 };
    },
    top: (x, z) => ({ ramp: R.steel, step: x < 2 ? 7 : z % 18 === 0 ? 2 : 5, rough: 0.8 }),
    side(z, y) {
      if (y > 14 && y < 23 && z > 20 && z < 44) {
        // 둥근 계기 둘
        const r = Math.min(Math.hypot(z - 27, y - 18.5), Math.hypot(z - 37, y - 18.5));
        return r < 3.4
          ? { ramp: R.paint, step: r > 2.4 ? 8 : 5, rough: 0.3, glow: r > 2.4 ? 0.8 : 0.35 }
          : { ramp: R.frame, step: 2, rough: 0.6 };
      }
      return y > 23
        ? { ramp: R.sun, step: 5, rough: 0.6 }
        : { ramp: R.steel, step: y % 5 === 0 ? 1 : 3, rough: 0.8 };
    },
  },
  'cab.pedestal': {
    front: (x, y) => ({ ramp: R.steel, step: y > 9 ? 6 : x % 4 === 0 ? 1 : 3, rough: 0.7 }),
    side: plainSide(R.steel),
  },
  'cab.chair': {
    front: (x, y) => ({
      ramp: R.tarpRed,
      step: x === 0 ? 3 : y === 21 ? 2 : x === 4 ? 7 : 5,
      height: 1,
      rough: 0.6,
    }),
    top: (x) => ({ ramp: R.tarpRed, step: x === 4 ? 8 : 6, rough: 0.6 }),
    side(z, y) {
      // 머리 받침과 등판의 골, 흰 테
      const edge = box(z, y, 22, 32);
      if (y >= 22 && y <= 23) return z < 7 || z > 14 ? null : { ramp: R.zinc, step: 5, rough: 0.4 };
      if (y > 23 && (z < 4 || z > 17)) return null;
      if (edge === 0 || y === 24 || (y > 23 && (z === 4 || z === 17)))
        return { ramp: R.tarpCream, step: 6, height: 2, rough: 0.6 };
      return { ramp: R.tarpRed, step: z % 5 === 0 ? 3 : 6, height: z % 5 === 0 ? -3 : 2, rough: 0.55 };
    },
  },
  'cab.cushion': {
    front: (_x, y) => ({ ramp: R.tarpRed, step: y === 4 ? 7 : y === 0 ? 2 : 5, rough: 0.6 }),
    top: (x, z, [w, , d]) =>
      box(x, z, w, d) === 0
        ? { ramp: R.tarpCream, step: 6, height: 2, rough: 0.6 }
        : { ramp: R.tarpRed, step: z % 5 === 0 ? 3 : 6, height: z % 5 === 0 ? -3 : 2, rough: 0.55 },
    side: (_z, y) => ({ ramp: R.tarpRed, step: y === 4 ? 6 : 4, rough: 0.6 }),
  },
  'cab.wheel': {
    // 옆에서 본 운전대: 기울어진 테와 기둥
    front(x, y) {
      const lean = 8 - Math.floor(y / 3);
      if (Math.abs(x - lean) < 1 + (y > 1 && y < 14 ? 0.6 : 0) && y > 0)
        return { ramp: R.frame, step: x < lean ? 7 : 4, height: 3, rough: 0.5 };
      return x > lean && Math.abs(y - 7 + Math.floor((x - lean) / 2)) < 1
        ? { ramp: R.frame, step: 5, rough: 0.6 }
        : null;
    },
  },
  'loft.board': {
    front: (_x, y) => ({ ramp: R.wood, step: y === 2 ? 7 : 4, height: y === 2 ? 2 : 0, rough: 0.7 }),
    top: (x, z) => wood(x, z, 0),
    side: (_z, y) => ({ ramp: R.wood, step: y === 2 ? 6 : 4, rough: 0.7 }),
  },
  'loft.bag': {
    front: (_x, y) => (y === 0 ? { ramp: R.frame, step: 1, rough: 1 } : quilted(R.paint, y + 1)),
    // 안쪽 끝에는 베개, 접어 젖힌 안감, 나머지는 누빈 침낭
    top(x, z) {
      if (z > 34) {
        const pillow = box(x, z, 17, 11, 2, 36);
        return pillow >= 0
          ? { ramp: R.tarpCream, step: pillow === 0 ? 5 : 8, height: pillow === 0 ? 0 : 4, rough: 1 }
          : { ramp: R.tile, step: 5, rough: 1 };
      }
      if (z > 28) return { ramp: R.tarpCream, step: z === 29 ? 4 : 7, height: 3, rough: 1 };
      return quilted(R.paint, z);
    },
    side: (z, _y) => (z > 34 ? { ramp: R.tile, step: 4, rough: 1 } : quilted(R.paint, z)),
  },
  'table.board': {
    front: (_x, y) => ({ ramp: R.wood, step: y ? 8 : 4, height: 2, rough: 0.5 }),
    top: (x, z, [w, , d]) => wood(x, z, box(x, z, w, d) === 0 ? 3 : z % 6 === 5 ? 0 : 2, 21),
    side: (_z, y) => ({ ramp: R.wood, step: y ? 7 : 4, rough: 0.5 }),
  },
  'tea.set': {
    // 김 나는 머그와 그릇, 펼친 책
    front(x, y) {
      if (y < 5 && x >= 1 && x <= 5)
        return { ramp: R.tarpRed, step: y === 4 ? 7 : x === 1 ? 6 : 4, height: 3, rough: 0.3 };
      if (x === 6 && y >= 1 && y <= 3) return { ramp: R.tarpRed, step: 5, rough: 0.3 };
      const bowl = y < 4 && Math.abs(x - 13.5) < 2.6 + y;
      if (bowl) return { ramp: R.tile, step: y === 3 ? 8 : 5, height: 3, rough: 0.3 };
      return y >= 4 && y < 6 && Math.abs(x - 13.5) < 4 - (y - 4) * 2
        ? { ramp: R.leaf, step: x % 2 ? 7 : 5, height: 2, rough: 0.8 }
        : null;
    },
  },
  'cards.three': {
    // 집게로 붙인 엽서 석 장: 바다, 노을, 숲
    front(x, y) {
      const cards = [
        [0, 2, R.signNavy],
        [10, 0, R.tarpRed],
        [18, 4, R.leaf],
      ] as const;
      for (const [left, low, ramp] of cards) {
        const edge = box(x, y, 9, 7, left, low);
        if (edge === 0) return { ramp: R.tarpCream, step: 7, height: 1, rough: 0.8 };
        if (edge > 0) return { ramp, step: y - low > 3 ? 6 : 3, height: 1, rough: 0.6 };
      }
      return null;
    },
  },
  'chest.box': {
    front(x, y, [w, h]) {
      if (x >= 10 && x <= 13 && y >= 6 && y <= 9)
        return { ramp: R.sun, step: y === 9 ? 8 : 5, height: 5, rough: 0.25 };
      if (y === 8) return { ramp: R.signOlive, step: 0, height: -4, rough: 0.9 };
      const corner = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) < 4;
      if (corner) return { ramp: R.zinc, step: 6, height: 3, rough: 0.3 };
      return { ramp: R.signOlive, step: BODY + (y > 8 ? 2 : 1) + (x % 8 === 0 ? -2 : 0), rough: 0.7 };
    },
    top: (x, z, [w, , d]) => ({
      ramp: R.signOlive,
      step: box(x, z, w, d) === 0 ? 7 : x === 5 || x === 18 ? 3 : 6,
      rough: 0.7,
    }),
    side: plainSide(R.signOlive, 0),
  },
};
const cushion: Faces = {
  front(x, y, [w, h]) {
    const edge = box(x, y, w, h);
    if (edge === 0 && Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) < 2) return null;
    return {
      ramp: R.sun,
      step: edge === 0 ? 3 : Math.abs(x - 6) + Math.abs(y - 6) < 3 ? 8 : 6,
      height: edge,
      rough: 0.95,
    };
  },
};
const arm: Faces = {
  front: (x, y, [w, h]) =>
    box(x, y, w, h) === 0 ? cord(R.paint, 1, y === h - 1 ? 2 : -1) : cord(R.paint, 1, 0),
  top: (x) => cord(R.paint, x, 2),
  side: (z, y, [, h]) => cord(R.paint, z, y === h - 1 ? 1 : -1),
};
const legs: Faces = {
  front: (x, y, [w]) =>
    x < 2 || x > w - 3 || y > 11 ? { ramp: R.wood, step: y > 11 ? 3 : x % 26 ? 3 : 5, rough: 0.7 } : null,
};
const SHARED: Readonly<Record<string, Faces>> = {
  'sofa.cushion': cushion,
  'sofa.left': arm,
  'sofa.right': arm,
  'table.legs': legs,
  'table.behind': legs,
};

export default defineAsset({
  id: 'camper/furniture',
  size: [FURNITURE_SHEET_WIDTH, FURNITURE_SHEET_HEIGHT],
  maps: { relief: 0.4 },
  paint(pb, rough) {
    paintTile(pb, rough, (u, v) => {
      const y = FURNITURE_SHEET_HEIGHT - 1 - v;
      for (const { id, size, sheet } of FURNITURE_PARTS) {
        const [w, h, d] = size;
        const [a, b] = [u - sheet[0], y - sheet[1]];
        if (a < 0 || b < 0 || a >= w + d || b >= h + d || (a >= w && b >= h)) continue;
        const faces = FACES[id] ?? SHARED[id];
        if (!faces) throw new Error(`가구 그림이 없다: ${id}`);
        if (a >= w) return (faces.side ?? faces.front)(a - w, b, size);
        if (b >= h) return (faces.top ?? faces.front)(a, b - h, size);
        return faces.front(a, b, size);
      }
      return null;
    });
  },
});
