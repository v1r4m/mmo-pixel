/** 빛나는 것과 짐, 칸막이의 그림. 자리와 치수는 shared/furniture.ts가 정한다 */
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';
import type { Faces, Paint } from './paints.ts';
import { BODY, board, box, f, plainSide, wood } from './paints.ts';

const metal = (step: number, height = 3): Texel => ({ ramp: R.zinc, step, height, rough: 0.3 });
const flat = (ramp: Ramp, step: number, height = 0, rough = 0.8): Texel => ({ ramp, step, height, rough });
const shine = (ramp: Ramp, step: number, glow: number): Texel => ({ ramp, step, rough: 0.2, glow });

const lantern: Paint = (x, y) => {
  const off = Math.abs(x - 3.5);
  // 받침, 불꽃이 든 유리, 뚜껑, 걸이
  if (y < 3) return off < (y ? 3 : 4) ? flat(R.tarpRed, y === 2 ? 7 : x < 3 ? 6 : 4, 2, 0.4) : null;
  if (y < 10) {
    if (off > 3) return metal(y % 3 ? 5 : 8, 2);
    const flame = off < 1 && y < 8;
    return shine(R.lit, flame ? 8 : off < 2 ? 7 : 6, flame ? 1 : 0.75);
  }
  if (y < 12) return off < (y === 10 ? 4 : 2) ? flat(R.tarpRed, y === 11 ? 8 : 5, 3, 0.4) : null;
  const ring = Math.hypot(x - 3.5, y - 11.5);
  return ring > 2.4 && ring < 3.6 ? metal(7, 1) : null;
};

/** 달을 보며 김을 올리는 커피잔. 네온관이라 가는 줄로만 그린다 */
const neon: Paint = (x, y, [w, h]) => {
  if (y === h - 1 && (x === 4 || x === w - 5)) return metal(7, 3);
  const cup =
    (y === 2 && x >= 4 && x <= 10) ||
    ((x === 3 || x === 11) && y >= 3 && y <= 8) ||
    (y === 8 && x > 3 && x < 11) ||
    (x === 13 && y >= 4 && y <= 6) ||
    (x === 12 && (y === 7 || y === 3));
  if (cup) return shine(R.rose, 7, 1);
  const steam = y >= 10 && y <= 13 && [5, 8].some((at) => x === at + (Math.floor(y / 2) % 2));
  if (steam) return shine(R.paint, 8, 0.8);
  const [far, bite] = [Math.hypot(x - 18, y - 9), Math.hypot(x - 20.6, y - 10.6)];
  if (far < 4.4 && bite > 3.6) return shine(R.lit, 8, 0.95);
  // 뒤를 받치는 어두운 판
  if (box(x, y, w, h) < 0) return null;
  const corner = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y);
  if (corner < 2) return null;
  return flat(R.signNavy, box(x, y, w, h) === 0 ? 4 : 1, box(x, y, w, h) === 0 ? 2 : -1, 0.6);
};

/** 물고기: 자리와 색, 보는 쪽 */
const FISH: readonly (readonly [x: number, y: number, ramp: Ramp, way: 1 | -1])[] = [
  [5, 6, R.sun, 1],
  [11, 4, R.tarpRed, -1],
];
const water: Paint = (x, y, [w, h]) => {
  if (y > h - 3) return flat(R.frame, y === h - 1 ? 6 : 3, 2, 0.4);
  if (y === 0) return flat(R.frame, 4, 1, 0.4);
  if (y === h - 3) return shine(R.paint, 8, 0.9);
  for (const [fx, fy, ramp, way] of FISH) {
    const at = (x - fx) * way;
    if (
      (y === fy && at >= -1 && at <= 1) ||
      (y === fy + 1 && at === 0) ||
      (at === -2 && Math.abs(y - fy) === 1)
    )
      return shine(ramp, at === 1 ? 8 : 6, 0.7);
  }
  if (y < 3) return flat(R.tarpCream, f.hash(x, y, 101) > 0.5 ? 7 : 5, 1);
  const weed = (x === 2 + (y % 2) && y < 8) || (x === w - 3 - (y % 3 === 0 ? 1 : 0) && y < 7);
  if (weed) return shine(R.leaf, y % 2 ? 7 : 5, 0.35);
  if (x === 8 && y % 3 === 0) return shine(R.tile, 8, 0.6);
  return shine(R.paint, y > 5 ? 7 : 6, x === 0 || x === w - 1 ? 0.5 : 0.75);
};

/** 음반: 가운데의 딱지와 결 */
const disc = (x: number, z: number): Texel | null => {
  const r = Math.hypot(x - 7, (z - 6) * 1.05);
  if (r < 0.8) return metal(8, 5);
  if (r < 2.2) return flat(R.tarpRed, 7, 3);
  if (r > 5.6) return null;
  return flat(R.frame, Math.floor(r) % 2 ? 2 : x < 7 && z > 6 ? 5 : 3, 2, 0.2);
};

/** 세 폭을 이은 그림: 모래 언덕 위로 뜬 해와 나는 새 */
const dunes = (x: number, y: number): Texel => {
  const wave = (level: number, wide: number, shift: number): number =>
    level + Math.sin((x + shift) / wide) * 3 + Math.sin((x + shift) / (wide * 0.4)) * 0.8;
  if (y < wave(9, 7, 0)) return flat(R.sun, y > wave(9, 7, 0) - 1.4 ? 7 : 5, 1);
  if (y < wave(16, 9, 11)) return flat(R.tarpRed, y > wave(16, 9, 11) - 1.4 ? 7 : 5, 1);
  if (y < wave(22, 6, 4)) return flat(R.signPlum, y > wave(22, 6, 4) - 1.4 ? 7 : 5, 1);
  if (Math.hypot(x - 25, y - 31) < 5.4) return flat(R.tarpCream, 8, 1);
  for (const [bx, by] of BIRDS)
    if (y - by === (Math.abs(x - bx) === 1 ? 1 : 0) && Math.abs(x - bx) < 3) return flat(R.frame, 3);
  return flat(R.paint, y > 36 ? 4 : 6, 0);
};
const BIRDS = [
  [7, 35],
  [12, 31],
  [34, 36],
] as const;
const divider =
  (picture: boolean): Paint =>
  (x, y, [w, h]) => {
    const lx = x % 13;
    // 폭마다 나무틀과 발
    if (x === w - 1 || lx === 0 || lx === 12)
      return lx === 0 && x > 0 && x < w - 1 && y % 14 === 6
        ? metal(7)
        : flat(R.wood, lx === 12 ? 4 : 6, 3, 0.6);
    if (y < 4) return null;
    if (y < 6 || y > h - 3) return flat(R.wood, y === h - 1 || y === 5 ? 7 : 4, 3, 0.6);
    // 뒤는 물 빠진 천과 덧댄 살
    if (picture) return dunes(x, y);
    if (y === 24 || y === 25) return flat(R.wood, y === 25 ? 6 : 3, 3);
    return flat(R.tarpCream, x % 3 === 0 ? 4 : 5, 0, 1);
  };

/** 여행 가방. 모서리의 가죽과 걸쇠, 다녀온 곳의 딱지 */
const luggage =
  (ramp: Ramp, stickers: readonly (readonly [x: number, y: number, ramp: Ramp])[]): Paint =>
  (x, y, [w, h]) => {
    const edge = box(x, y, w, h);
    const corner = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y);
    if (corner < 1) return null;
    if (corner < 4) return flat(R.wood, 6, 3, 0.6);
    const seam = Math.floor(h * 0.62);
    const clasp = Math.abs(Math.abs(x - (w - 1) / 2) - 7) < 1.1;
    if (clasp && Math.abs(y - seam) < 1.6) return metal(y > seam ? 8 : 5, 5);
    const grip = Math.abs(x - (w - 1) / 2) < 3.6 && Math.abs(y - seam + 3) < 1.1;
    if (grip) return flat(R.wood, y > seam - 3 ? 7 : 3, 4, 0.5);
    if (y === seam) return flat(ramp, 1, -4);
    for (const [sx, sy, dye] of stickers) {
      const at = box(x, y, 4, 3, sx, sy);
      if (at >= 0) return flat(at ? R.tarpCream : dye, 7, 2);
    }
    return flat(ramp, BODY + (y > seam ? 1 : 0) + (edge === 0 ? 1 : 0), edge === 0 ? 2 : 0, 0.7);
  };
const lidOf =
  (ramp: Ramp): Paint =>
  (x, z, [w, , d]) => {
    const corner = Math.min(x, w - 1 - x) + Math.min(z, d - 1 - z);
    if (corner < 3) return flat(R.wood, 6, 3, 0.6);
    const strap = x === 5 || x === w - 6;
    return strap ? flat(R.wood, 4, 3, 0.6) : flat(ramp, box(x, z, w, d) === 0 ? 7 : 6, 0, 0.7);
  };

const FLAGS = [R.tarpRed, R.sun, R.tarpCream, R.paint, R.leaf];

export const LATEST: Readonly<Record<string, Faces>> = {
  'lantern.body': { front: lantern },
  'neon.sign': { front: neon },
  'aquarium.tank': {
    front: water,
    back: water,
    side: (z, y, [, h, d]) => water(z + 9, y, [16, h, d]),
    top: (x, z, [w, , d]) => {
      const edge = box(x, z, w, d);
      return edge === 0 ? flat(R.frame, 6, 2, 0.4) : flat(R.frame, z === 3 && x % 3 ? 7 : 4, 0, 0.4);
    },
  },
  'record.box': {
    front(x, y, [w, h]) {
      if (y === 0) return x < 3 || x > w - 4 ? flat(R.frame, 2) : flat(R.frame, 0, -3);
      if (x >= 14 && x <= 17 && y === 2) return metal(x % 2 ? 8 : 5, 4);
      if (x >= 3 && x <= 9 && y > 0 && y < h - 1) return flat(R.tarpCream, y % 2 ? 7 : 4, 1);
      return wood(x, y, y === h - 1 ? 3 : 1);
    },
    top(x, z, [w, , d]) {
      // 음반과 그 위에 걸친 바늘대
      if ((x === 15 && z > 5 && z < 11) || (x === 14 && z === 5) || (x === 13 && z === 4)) return metal(8, 6);
      if (Math.hypot(x - 15, z - 10) < 1.6) return metal(5, 4);
      return disc(x, z) ?? flat(R.sun, box(x, z, w, d) === 0 ? 7 : 5, 0, 0.6);
    },
    side: plainSide(R.wood, 1, 0.5),
    back: board(R.wood, 0),
  },
  'record.lid': {
    front(x, y, [w, h]) {
      const edge = box(x, y, w, h);
      if (edge === 0) return wood(x, y, 2);
      // 뚜껑 안에 세워 둔 음반 재킷
      const sleeve = box(x, y, 9, 8, 5, 1);
      if (sleeve >= 0) {
        if (sleeve === 0) return flat(R.tarpCream, 7, 2);
        return Math.hypot(x - 9, y - 5) < 2.2 ? flat(R.sun, 8, 2) : flat(R.signPlum, y > 4 ? 6 : 4, 2);
      }
      return flat(R.tarpRed, 4, -1, 1);
    },
    back: board(R.wood, 1),
    side: plainSide(R.wood, 1, 0.5),
    top: (x, z) => wood(x, z, 3),
  },
  'screen.panels': {
    front: divider(true),
    back: divider(false),
    side: (z) => flat(R.wood, z ? 4 : 6, 0, 0.6),
    top: (x) => flat(R.wood, x % 13 === 0 ? 4 : 7, 0, 0.6),
  },
  'bench.legs': {
    front(x, y, [w]) {
      const at = Math.min(x, w - 1 - x);
      if (at < 3) return flat(R.wood, at ? 4 : 6, 2);
      return y === 3 ? flat(R.wood, 4, 1) : null;
    },
    side: (z, y, [, , d]) => (Math.min(z, d - 1 - z) < 2 || y === 3 ? flat(R.wood, 4) : null),
    top: () => null,
  },
  'bench.seat': {
    // 헌 옷을 꼬아 짠 방석. 술이 앞으로 늘어졌다
    front(x, y, [w]) {
      if (y === 0) return flat(R.wood, 4, 1);
      if (x < 4 || x > w - 5) return wood(x, y, y === 3 ? 3 : 1);
      return flat(FLAGS[Math.floor(x / 4) % 5] ?? R.sun, y === 3 ? 7 : x % 2 ? 4 : 6, 2, 1);
    },
    top(x, z, [w]) {
      if (x < 4 || x > w - 5) return wood(x, z, z === 0 ? 3 : 1);
      const twist = (x + (z % 4 < 2 ? 0 : 1)) % 2;
      return flat(FLAGS[Math.floor(x / 4) % 5] ?? R.sun, twist ? 5 : 7, twist ? 0 : 3, 1);
    },
    side: (_z, y) => flat(R.wood, y === 3 ? 7 : 4),
  },
  'suitcases.lower': {
    front: luggage(R.tarpRed, [
      [2, 6, R.sun],
      [17, 2, R.paint],
    ]),
    back: luggage(R.tarpRed, [[4, 3, R.leaf]]),
    side: luggage(R.tarpRed, []),
    top: lidOf(R.tarpRed),
  },
  'suitcases.upper': {
    front: luggage(R.paint, [[15, 7, R.tarpRed]]),
    back: luggage(R.paint, [[3, 2, R.sun]]),
    side: luggage(R.paint, []),
    top: lidOf(R.paint),
  },
  'pennant.line': {
    front(x, y, [w, h]) {
      // 줄은 가운데가 처지고, 세모 깃발이 여섯
      const sag = Math.round(1.6 * (1 - ((x - w / 2) / (w / 2)) ** 2));
      const hang = h - 1 - sag - y;
      if (hang === 0) return flat(R.tarpCream, 7, 1);
      const at = (x - 1) % 5;
      if (hang < 0 || x < 1 || at > 4) return null;
      if (Math.abs(at - 2) > 2.4 - hang * 0.45 || hang > 5) return null;
      return flat(FLAGS[Math.floor((x - 1) / 5) % 5] ?? R.sun, hang === 1 ? 7 : at < 2 ? 6 : 5, 2, 0.9);
    },
  },
};
