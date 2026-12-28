/** 처음 받는 차에는 없는 가구의 그림. 자리와 치수는 shared/furniture.ts가 정한다 */
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';
import type { Faces, Paint } from './paints.ts';
import { BODY, board, box, cord, f, panel, plainSide, wood } from './paints.ts';

const brass = (step: number): Texel => ({ ramp: R.sun, step, height: 4, rough: 0.3 });
const metal = (step: number, height = 3): Texel => ({ ramp: R.zinc, step, height, rough: 0.3 });
const dark = (step = 1): Texel => ({ ramp: R.frame, step, height: -4, rough: 0.9 });
const flat = (ramp: Ramp, step: number, height = 0, rough = 0.8): Texel => ({ ramp, step, height, rough });
/** 서로 이어 붙인 철판: 못 넷과 군데군데 벗겨진 칠 */
const plate = (ramp: Ramp, a: number, b: number, w: number, h: number, tone = 0): Texel => {
  const edge = box(a, b, w, h);
  const corner = Math.min(a, w - 1 - a) === 2 && Math.min(b, h - 1 - b) === 2;
  if (corner) return metal(7, 2);
  if (edge > 0 && f.patches(a, b, 16, 23) > 0.76) return flat(R.rust, 4, -1, 0.9);
  return flat(ramp, BODY + tone + (edge === 0 ? 1 : 0), edge === 0 ? 2 : 0, 0.5);
};

// 책상 ------------------------------------------------------------------------------------------------

const desk: Record<string, Faces> = {
  'desk.drawers': {
    front(x, y, [w]) {
      if (y < 2) return dark();
      // 서랍 셋. 맨 위는 짝이 맞지 않는 것을 끼웠다
      const tier = Math.floor((y - 2) / 7);
      const edge = box(x, y - 2 - tier * 7, w - 2, 7, 1, 0);
      if (edge >= 2 && x >= 5 && x <= 9) return brass(edge > 2 ? 4 : 7);
      return panel(edge, tier === 2 ? R.paint : R.wood, 1);
    },
    side: (z, y, [, h, d]) => {
      const edge = box(z, y, d - 6, h - 6, 3, 3);
      return edge === 0 ? flat(R.wood, 2, -3) : wood(z, y, edge > 0 ? 0 : 1);
    },
    back: board(R.wood),
  },
  'desk.trestle': {
    front: (x) => (x < 2 || x > 3 ? flat(R.wood, x % 2 ? 4 : 6, 1) : null),
    // A자로 벌어진 다리와 가로대
    side(z, y, [, h, d]) {
      const lean = Math.floor((h - y) / 5);
      const reach = Math.min(Math.abs(z - (5 - lean)), Math.abs(z - (d - 6 + lean)));
      if (reach < 1.1) return flat(R.wood, 5, 2);
      return y >= 8 && y <= 9 && z > 3 && z < d - 4 ? flat(R.wood, y === 9 ? 6 : 3, 1) : null;
    },
    top: () => null,
  },
  'desk.board': {
    front: (_x, y) => flat(R.wood, y ? 8 : 4, 2, 0.5),
    side: (_z, y) => flat(R.wood, y ? 7 : 4, 0, 0.5),
    top(x, z, [w, , d]) {
      const edge = box(x, z, w, d);
      // 칼자국 난 받침판, 펼쳐 둔 공책, 자, 연필 둘
      const mat = box(x, z, 23, 15, 18, 4);
      const note = box(x, z, 13, 9, 23, 7);
      if (note >= 0) {
        if (x === 29) return flat(R.tarpCream, 4, -1);
        return flat(R.tarpCream, note > 0 && z % 2 && f.hash(x >> 2, z, 51) > 0.3 ? 5 : 8, 2);
      }
      if (mat >= 0) return flat(R.leaf, mat === 0 ? 6 : x % 5 === 0 || z % 5 === 0 ? 5 : 3, 1);
      if (x >= 4 && x <= 14 && z === 6) return flat(R.sun, x === 14 ? 2 : 7, 2);
      if (x >= 6 && x <= 15 && z === 9) return flat(R.tarpRed, x === 6 ? 2 : 6, 2);
      if (x >= 43 && x <= 44 && z > 3 && z < 20) return metal(z % 3 ? 7 : 4, 1);
      return wood(x, z, edge === 0 ? 3 : z % 8 === 7 ? 0 : 2, 21);
    },
  },
};

// 안락의자 --------------------------------------------------------------------------------------------

/** 단추로 당겨 마름모꼴로 부푼 천 */
const tufted = (a: number, b: number, tone = 0): Texel => {
  const [p, q] = [(((a + b) % 10) + 10) % 10, (((a - b) % 10) + 10) % 10];
  if (p === 0 && q === 0) return { ramp: R.sun, step: 7, height: -3, rough: 0.4 };
  const low = Math.min(p, q, 10 - p, 10 - q);
  const step = BODY + 1 + tone + (low === 0 ? -2 : b % 5 === 0 ? 1 : 0);
  return { ramp: R.leaf, step, height: low * 1.5 - 3, rough: 0.95 };
};
const chairArm: Faces = {
  front(x, y, [w, h]) {
    if (y < 2) return x > 0 && x < w - 1 ? flat(R.wood, 4) : null;
    // 둥글게 말린 팔걸이의 앞. 나무 구슬이 박혔다
    if (y === h - 1 && (x === 0 || x === w - 1)) return null;
    if (x === 2 && y === h - 4) return brass(8);
    return flat(R.leaf, box(x, y, w, h - 2, 0, 2) === 0 ? 7 : 4, 2, 1);
  },
  top: (x) => flat(R.leaf, [5, 7, 8, 7, 5][x] ?? 6, 2, 1),
  // 걸친 담요, 가장자리를 두른 놋쇠 못, 밑단의 주름치마
  side(z, y, [, h, d]) {
    if (y < 2) return z < 3 || z > d - 4 ? flat(R.wood, 4) : null;
    // 걸쳐 둔 체크무늬 담요. 끝에 술이 달렸다
    const hang = h - 1 - y;
    if (z >= 8 && z <= 16 && hang < 10) {
      if (hang === 9) return z % 2 ? flat(R.tarpCream, 6, 3, 1) : flat(R.leaf, 4, 1, 1);
      const line = z % 4 === 0 || hang % 4 === 2;
      return flat(line ? R.tarpCream : R.tarpRed, line ? 7 : z === 16 ? 4 : 6, 4, 1);
    }
    const up = h - 1 - y;
    if (up < 3) return flat(R.leaf, [8, 7, 5][up] ?? 5, 3 - up, 1);
    if (y < 5) return flat(R.leaf, z % 6 === 0 ? 4 : y === 4 ? 6 : 5, z % 6 === 0 ? -1 : 1, 1);
    if (y === 5) return flat(R.leaf, 2, -2, 1);
    if ((y === 7 || z === d - 2) && (z + y) % 3 === 0) return brass(8);
    return flat(R.leaf, BODY + 1 + (f.patches(z, y, 32, 26) > 0.62 ? -1 : 0), 1, 1);
  },
};
const armchair: Record<string, Faces> = {
  'armchair.rest': {
    front(x, y, [w, h]) {
      const [side, up] = [Math.min(x, w - 1 - x), h - 1 - y];
      if (side + up < 3) return null;
      if (up < 2 || side === 0) return flat(R.leaf, up === 0 ? 8 : 6, 3, 1);
      return tufted(x - 4, y - 5, y < 16 ? -1 : 0);
    },
    top: (_x, z) => flat(R.leaf, z < 2 ? 5 : 7, 2, 1),
    side(z, y, [, h, d]) {
      if (y < 2) return z < 3 || z > d - 4 ? flat(R.wood, 4) : null;
      if (y > h - 4) return flat(R.leaf, y === h - 1 ? 8 : 6, 2, 1);
      if ((z === 1 || z === d - 2) && y % 3 === 0) return brass(8);
      return flat(R.leaf, BODY + (z < 2 ? 2 : 1), 1, 1);
    },
    // 뒤는 못으로 둘러 박은 한 장짜리 천
    back(x, y, [w, h]) {
      const [side, up] = [Math.min(x, w - 1 - x), h - 1 - y];
      if (side + up < 3) return null;
      if (y < 2) return side < 4 ? flat(R.wood, 4) : null;
      const edge = Math.min(side, up, y - 2);
      if (edge === 1 && (x + y) % 3 === 0) return brass(8);
      return edge < 2 ? flat(R.leaf, 6, 2, 1) : cord(R.leaf, x, -1);
    },
  },
  'armchair.seat': {
    front(x, y) {
      if (y < 2) return dark(0);
      if (y === 6) return flat(R.leaf, 1, -4, 1);
      return y > 6 ? flat(R.leaf, y > 10 ? 8 : 6, 3, 1) : cord(R.leaf, x, -1);
    },
    // 체크무늬 무릎 담요를 한쪽에 걸쳤다
    top(x, z, [w, , d]) {
      if (x > 11 && x < 20) {
        const line = x % 4 === 0 || z % 4 === 0;
        return flat(line ? R.tarpCream : R.tarpRed, line ? 6 : 5, 3, 1);
      }
      return flat(R.leaf, box(x, z, w, d) === 0 ? 5 : 7, 2, 1);
    },
  },
  'armchair.left': chairArm,
  'armchair.right': chairArm,
};

// 서랍장 ----------------------------------------------------------------------------------------------

/** 버려진 가구에서 모아 온 서랍 여섯. 색이 저마다 다르다 */
const SCRAPS = [R.paint, R.sun, R.tarpCream, R.tarpRed, R.leaf, R.signNavy];
const cabinet: Record<string, Faces> = {
  'cabinet.feet': {
    front: (x, _y, [w]) => (x < 3 || x > w - 4 ? flat(R.wood, 4) : null),
    side: (z, _y, [, , d]) => (z < 3 || z > d - 4 ? flat(R.wood, 3) : null),
    top: () => null,
  },
  'cabinet.body': {
    front(x, y, [w, h]) {
      if (box(x, y, w, h) === 0) return wood(x, y, y === h - 1 ? 3 : 1);
      const [i, j] = [x < w / 2 ? 0 : 1, Math.floor((y - 1) / 7.4)];
      const [lx, ly] = [x - 1 - i * 15, y - 1 - Math.ceil(j * 7.4)];
      const edge = box(lx, ly, 14, 6, 0.5, 0.5);
      if (edge < 0) return flat(R.wood, 1, -4);
      if (ly >= 3 && ly <= 4 && lx >= 6 && lx <= 8) return brass(ly === 4 ? 8 : 4);
      const ramp = SCRAPS[(i + j * 2) % 6] ?? R.wood;
      const worn = f.hash(x, y, 61) > 0.93;
      return worn ? flat(R.wood, 4, -1) : flat(ramp, edge < 1 ? 6 : 5, edge < 1 ? 2 : 0, 0.6);
    },
    // 가운데에 뜨개 깔개
    top(x, z, [w, , d]) {
      const lace = box(x, z, 16, 10, 8, 2);
      if (lace >= 0) return flat(R.tarpCream, lace === 0 ? ((x + z) % 2 ? 8 : 4) : (x + z) % 3 ? 7 : 5, 2, 1);
      return wood(x, z, box(x, z, w, d) === 0 ? 3 : 1);
    },
    side: (z, y, [, h, d]) => {
      const edge = box(z, y, d - 4, h - 4, 2, 2);
      return edge === 0 ? flat(R.wood, 2, -3) : wood(z, y, edge > 0 ? 0 : 1);
    },
    // 등판에 엇갈려 댄 버팀목
    back(x, y, size) {
      const [w, h] = size;
      const edge = box(x, y, w, h);
      if (edge < 2) return wood(x, y, edge ? 1 : 3);
      const slope = ((y - 2) / (h - 5)) * (w - 5);
      const cross = Math.min(Math.abs(x - 2 - slope), Math.abs(w - 3 - x - slope));
      if (cross < 1.6) return { ...wood(x, y, 3), height: 4 };
      return { ...wood(x, y, cross < 2.6 ? -3 : -1), height: -3 };
    },
  },
};

// 걸상, 화분, 난로 --------------------------------------------------------------------------------------

const small: Record<string, Faces> = {
  'stool.legs': {
    front(x, y, [w]) {
      const side = Math.min(x, w - 1 - x);
      if (side < 2) return metal(side ? 3 : 6, 1);
      return y === 4 ? metal(6, 2) : null;
    },
    side: (z, y, [, , d]) => (Math.min(z, d - 1 - z) < 1 || y === 4 ? metal(4, 1) : null),
    top: () => null,
  },
  'stool.seat': {
    front: (_x, y) => (y === 0 ? metal(4, 0) : flat(R.tarpRed, y === 2 ? 7 : 4, 2, 0.4)),
    side: (_z, y) => (y === 0 ? metal(3, 0) : flat(R.tarpRed, y === 2 ? 6 : 4, 2, 0.4)),
    top(x, z, [w, , d]) {
      const corner = Math.min(x, w - 1 - x) + Math.min(z, d - 1 - z);
      if (corner < 2 && z > 2) return null;
      // 찢어진 자리를 천 띠로 붙였다
      if (Math.abs(x - z - 1) < 1.1 && z > 2 && z < 9) return flat(R.tarpCream, 6, 2);
      return flat(R.tarpRed, corner < 4 ? 5 : x < 8 ? 7 : 6, 2, 0.4);
    },
  },
  'plant.pot': {
    // 페인트 통을 화분으로 쓴다. 흘러내린 물감이 남아 있다
    front(x, y, [w, h]) {
      if (y >= h - 2) return metal(y === h - 1 ? 7 : 4, 3);
      const drip = y > 6 - Math.floor(f.hash(x, 0, 71) * 6);
      if (y < 7 && drip) return flat(R.sun, x < 3 ? 7 : 5, 2, 0.4);
      return metal(x === 1 ? 7 : x > w - 3 ? 3 : 5, 0);
    },
    side: (z, y, [, h]) => metal(y >= h - 2 ? 6 : z % 5 === 0 ? 3 : 4, 0),
    top: (x, z, [w, , d]) =>
      box(x, z, w, d) === 0 ? metal(6, 2) : flat(R.wood, f.hash(x, z, 72) > 0.6 ? 3 : 1),
  },
  'plant.leaves': {
    front(x, y) {
      // 앞에 온 잎부터. 잎은 줄기에서 비스듬히 처지고, 가운데 맥이 밝다
      for (const [cx, cy, lean, long, tone] of LEAVES) {
        const [dx, dy] = [x - cx, y - cy];
        const [along, across] = [
          dx * Math.cos(lean) + dy * Math.sin(lean),
          dy * Math.cos(lean) - dx * Math.sin(lean),
        ];
        const t = along / long;
        if (t < -1 || t > 1) continue;
        const half = 3.1 * Math.sqrt(1 - t * t) * (t > 0 ? 1 - t * 0.35 : 1);
        if (Math.abs(across) > half) continue;
        if (Math.abs(across) < 0.5) return flat(R.leaf, 8 + Math.min(tone, 0), 1, 0.35);
        const rim = Math.abs(across) > half - 0.9;
        return flat(R.leaf, BODY + tone + (rim ? -2 : across > 0 ? 2 : 0), rim ? 0 : 3, 0.35);
      }
      const stem = 8 + Math.round(Math.sin(y / 5));
      return y < 25 && (x === stem || (y < 14 && x === stem - 1)) ? flat(R.wood, x === stem ? 4 : 6) : null;
    },
  },
  'heater.tank': {
    front: (x, y, [w]) => {
      if (x >= 9 && x <= 11 && y >= 2 && y <= 3) return flat(R.sun, 7, 1, 0.3);
      return flat(R.paint, y === 4 ? 7 : y === 0 ? 2 : x < 2 || x > w - 3 ? 4 : 5, 1, 0.4);
    },
    top: (x, z, [w, , d]) => flat(R.paint, box(x, z, w, d) === 0 ? 7 : 5, 0, 0.4),
    side: plainSide(R.paint, 0, 0.4),
  },
  'heater.stove': {
    front(x, y, [w, h]) {
      if (x === 0 || x === w - 1) return metal(x ? 4 : 7);
      if (y > h - 3) return flat(R.frame, y === h - 1 ? 5 : 2, 0, 0.5);
      // 달아오른 심지 통과 그 앞의 쇠창살
      if (y % 4 === 3) return flat(R.frame, 5, 4, 0.4);
      const heat = 1 - Math.abs(x - 5.5) / 7 - y / 26;
      const coil = (x + y) % 2 === 0;
      return {
        ramp: R.lit,
        step: heat > 0.55 ? 8 : heat > 0.35 ? 7 : 5,
        rough: 0.8,
        glow: heat * (coil ? 1 : 0.7),
      };
    },
    side: (z, y, [, h, d]) =>
      y > 2 && y < h - 3 && z > 1 && z < d - 2 && y % 3 === 0 ? dark(1) : metal(z < 2 ? 6 : 4, 1),
    back: (x, y, [w, h]) =>
      y > 2 && y < h - 3 && x > 2 && x < w - 3 && y % 3 === 0 ? dark(1) : metal(x < 1 ? 7 : 5, 1),
  },
  'heater.lid': {
    front: (_x, y) => flat(R.frame, y ? 6 : 3, 2, 0.4),
    side: (_z, y) => flat(R.frame, y ? 5 : 3, 2, 0.4),
    top(x, z, [w, , d]) {
      const r = Math.hypot(x - (w - 1) / 2, (z - (d - 1) / 2) * 1.15);
      if (r < 5 && Math.floor(r) % 2 === 0)
        return { ramp: R.lit, step: 4, height: -2, rough: 0.8, glow: 0.3 };
      return flat(R.frame, box(x, z, w, d) === 0 ? 7 : 4, 1, 0.4);
    },
  },
};
/** 잎: 가운데, 기운 각도, 길이의 반, 밝기. 앞에 온 것이 먼저다 */
const LEAVES: readonly (readonly [x: number, y: number, lean: number, long: number, tone: number])[] = [
  [4.4, 10, 2.6, 5, 1],
  [11.5, 13.5, 0.45, 5, 0],
  [4.2, 18, 2.35, 5.2, 0],
  [11.6, 21.5, 0.75, 5.2, 1],
  [5.6, 25.4, 2.05, 5.2, 1],
  [9.4, 27, 1.35, 4.9, 0],
  [11.6, 7.4, 0.1, 4.2, -1],
  [8, 15, 1.7, 5, -2],
  [8, 22, 1.4, 5, -2],
];

// 오락기와 세탁기 ---------------------------------------------------------------------------------------

/** 오락기의 옆과 앞판에 두른 줄무늬 */
const racing = (a: number, b: number): Texel | null => {
  const at = (((a + b) % 24) + 24) % 24;
  if (at < 3) return flat(R.sun, 6, 1, 0.5);
  return at < 6 ? flat(R.tarpRed, 5, 1, 0.5) : null;
};
/** 화면 속: 달 밝은 밤 언덕길을 달리는 캠핑카. 17 × 14 */
const game: Paint = (x, y) => {
  const glow = (ramp: Ramp, step: number, light: number): Texel => ({ ramp, step, rough: 0.9, glow: light });
  if (y > 12) return glow(R.sun, x < 7 ? 8 : 3, x < 7 ? 0.7 : 0.2);
  if (Math.hypot(x - 13, y - 10) < 1.9) return glow(R.lit, 8, 0.9);
  if (x >= 4 && x <= 10 && y >= 3 && y <= 6) {
    if (y === 3) return x === 5 || x === 9 ? glow(R.frame, 1, 0) : glow(R.tarpRed, 5, 0.5);
    if (y === 5 && (x === 5 || x === 7 || x === 9)) return glow(R.lit, 8, 1);
    return glow(y === 4 ? R.tarpRed : R.tarpCream, 7, 0.6);
  }
  if (y < 3) return glow(R.paint, y === 1 && x % 5 < 2 ? 8 : 3, y === 1 && x % 5 < 2 ? 0.8 : 0.3);
  const hill = 5 + Math.sin(x / 2.4) * 1.8;
  if (y < hill) return glow(R.paint, 5, 0.45);
  return glow(R.signNavy, f.hash(x, y, 81) > 0.92 ? 8 : 3, f.hash(x, y, 81) > 0.92 ? 0.8 : 0.35);
};
/** 오락기의 뒤: 못 박은 아연 철판, 바람구멍, 늘어진 전선, 노란 주의 딱지 */
const cabinetBack =
  (low: number, high: number): Paint =>
  (x, y, [w, h]) => {
    const edge = box(x, y, w, h);
    if (edge === 0) return flat(R.tarpRed, 6, 3, 0.5);
    const cord = Math.abs(x - 4 - Math.round(Math.sin(y / 3.4) * 1.3)) < 1 && y < h - 5;
    if (cord) return flat(R.frame, y % 2 ? 2 : 4, 5, 0.6);
    if (y > low && y < high && x > 7 && x < w - 4) return y % 2 ? dark(1) : metal(7, 1);
    const label = box(x, y, 6, 4, w - 9, high + 2);
    if (label >= 0) return flat(label ? R.frame : R.sun, label ? 2 : 7, 1);
    if (edge === 2 && (x + y) % 5 === 0) return metal(8, 3);
    if (f.patches(x, y, 16, 27) > 0.74) return flat(R.rust, 4, -1, 0.9);
    return { ramp: R.zinc, step: edge === 1 ? 3 : 5, height: 0, rough: 0.35 };
  };
const machines: Record<string, Faces> = {
  'arcade.base': {
    front(x, y, [w, h]) {
      if (y < 2) return dark();
      // 동전 넣는 문
      const door = box(x, y, 10, 11, 6, 5);
      if (door >= 0) {
        if ((x === 8 || x === 13) && y >= 11 && y <= 13) return { ...flat(R.lit, 8), glow: 0.7 };
        if (door > 0 && y >= 6 && y <= 8 && x >= 8 && x <= 13) return dark(y === 8 ? 0 : 2);
        return metal(door === 0 ? 6 : 4, door === 0 ? 3 : 1);
      }
      const edge = box(x, y, w, h);
      if (edge === 0) return flat(R.signNavy, 7, 2, 0.5);
      return racing(x, y) ?? flat(R.signNavy, 4, 0, 0.5);
    },
    side: (z, y, [, h, d]) => {
      if (y < 2) return dark();
      if (box(z, y, d, h) === 0) return flat(R.signNavy, 7, 2, 0.5);
      return racing(z + 4, y) ?? flat(R.signNavy, 4, 0, 0.5);
    },
    back: cabinetBack(4, 13),
  },
  'arcade.deck': {
    front: (x, y) => flat(R.frame, y === 2 ? 7 : x % 6 === 0 ? 2 : 4, 1, 0.5),
    side: (_z, y) => flat(R.frame, y === 2 ? 6 : 3, 1, 0.5),
    top(x, z) {
      // 앞쪽의 빨간 막대 하나와 단추 넷
      const stick = Math.hypot(x - 6, z - 5);
      if (stick < 2.3) return flat(R.tarpRed, x < 6 && z > 5 ? 8 : 6, 6, 0.2);
      if (stick < 3.6) return flat(R.frame, 1, -2);
      for (const [bx, bz, ramp] of BUTTONS) {
        const r = Math.max(Math.abs(x - bx), Math.abs(z - bz));
        if (r < 1.1) return flat(ramp, x <= bx && z >= bz ? 8 : 6, 4, 0.2);
      }
      return flat(R.frame, box(x, z, 24, 23) === 0 ? 7 : z < 2 ? 6 : 4, 0, 0.5);
    },
  },
  'arcade.screen': {
    front(x, y, [w, h]) {
      // 위에는 불 켜진 간판, 아래에는 둥근 유리 속의 놀이
      if (y >= h - 7) {
        const sign = box(x, y, w, 7, 0, h - 7);
        if (sign === 0) return flat(R.signNavy, 7, 3, 0.5);
        const star =
          Math.abs(x - 5) + Math.abs(y - (h - 4)) < 2 || Math.abs(x - 16) + Math.abs(y - (h - 4)) < 2;
        const bar = y === h - 4 && x > 7 && x < 14;
        return {
          ...flat(star || bar ? R.tarpRed : R.lit, star || bar ? 4 : 8),
          glow: star || bar ? 0.3 : 0.75,
        };
      }
      const glass = box(x, y, 18, 16, 2, 2);
      if (glass < 0) return flat(R.signNavy, x === 0 || x === w - 1 ? 7 : 2, 2, 0.5);
      if (glass === 0) return flat(R.frame, 1, -3, 0.3);
      return game(x - 3, y - 3, [16, 14, 0]);
    },
    top: (x, z, [w, , d]) => flat(R.signNavy, box(x, z, w, d) === 0 ? 7 : z % 3 ? 5 : 3, 0, 0.6),
    side: (z, y, [, h, d]) =>
      box(z, y, d, h) === 0
        ? flat(R.signNavy, 7, 2, 0.5)
        : (racing(z + 4, y + 21) ?? flat(R.signNavy, 4, 0, 0.5)),
    back: cabinetBack(8, 18),
  },
  'washer.body': {
    front(x, y, [w, h]) {
      if (y < 2) return dark();
      const edge = box(x, y, w, h - 2, 0, 2);
      if (y > h - 8) {
        // 다이얼, 세제 칸, 켜진 표시등
        if (y === h - 7) return flat(R.tile, 2, -3, 0.4);
        if (Math.abs(x - 16) < 2 && Math.abs(y - (h - 4)) < 2)
          return flat(R.frame, x === 16 && y >= h - 4 ? 8 : 4, 2, 0.7);
        if (x === 11 && y === h - 4) return { ...flat(R.lit, 8), glow: 0.9 };
        const tray = box(x, y, 7, 4, 2, h - 6);
        if (tray >= 0) return flat(R.tile, tray === 0 ? 4 : 7, tray === 0 ? -1 : 1, 0.4);
        return flat(R.tile, edge === 0 ? 8 : 6, 1, 0.35);
      }
      const r = Math.hypot(x - 10.5, y - 11.5);
      if (r < 5.4) {
        // 유리 너머로 돌던 빨래와 물. 왼쪽 위에 비친 빛
        if (Math.abs(x - 7.5) + Math.abs(y - 14.5) < 1.6) return flat(R.tile, 8, 0, 0.7);
        const heap = 11 + Math.round(Math.sin(x * 0.9) * 1.2);
        if (y > heap) return flat(R.glass, y === heap + 1 ? 6 : 3, 0, 0.7);
        return flat(x < 9 ? R.tarpRed : x < 13 ? R.tarpCream : R.sun, y === heap ? 7 : 5, 0, 0.9);
      }
      if (r < 6.5) return flat(R.frame, 2, -2, 0.8);
      if (r < 7.7) return flat(R.zinc, y > 11 ? 8 : 6, 2, 0.7);
      if (x >= 18 && x <= 19 && y >= 10 && y <= 13) return metal(7, 5);
      if (box(x, y, 4, 4, 1, 17) >= 0) return flat(R.leaf, 6, 1);
      if (f.patches(x, y, 16, 24) > 0.76) return flat(R.rust, 4, -1, 0.9);
      return flat(R.tile, edge === 0 ? 7 : 5, edge === 0 ? 2 : 0, 0.35);
    },
    // 위에 개어 둔 수건 한 장
    top: (x, z, [w, , d]) => flat(R.tile, box(x, z, w, d) === 0 ? 8 : z % 7 === 6 ? 5 : 6, 0, 0.4),
    // 옆에는 눌러 만든 골과 여행지마다 붙인 딱지
    side(z, y, [, h, d]) {
      if (y < 2) return dark();
      for (const [cz, cy, sticker] of STICKERS) {
        const r = Math.hypot(z - cz, y - cy);
        if (r < 2.9) return flat(r > 1.9 ? R.tarpCream : sticker, r > 1.9 ? 7 : 5, 2, 0.6);
      }
      if (y === h - 5 || y === 6) return flat(R.tile, 3, -3);
      if (y === h - 6 || y === 5) return flat(R.tile, 7, 2, 0.4);
      return plate(R.tile, z, y - 2, d, h - 2, 0);
    },
    // 뒤: 덮개 판과 물 호스
    back(x, y, [w, h]) {
      if (y < 2) return dark();
      const hose = Math.abs(x - 17 - Math.round(Math.sin(y / 4) * 1.4)) < 1 && y < h - 4;
      if (hose) return flat(R.frame, y % 2 ? 6 : 3, 4, 0.7);
      const hatch = box(x, y, 11, 13, 3, 6);
      if (hatch === 0) return flat(R.zinc, 3, -2);
      return hatch > 0 ? metal(y % 3 ? 5 : 3, 0) : plate(R.tile, x, y - 2, w, h - 2, -1);
    },
  },
};
const STICKERS: readonly (readonly [number, number, Ramp])[] = [
  [7, 17, R.tarpRed],
  [12, 13, R.paint],
  [6, 11, R.sun],
];
const BUTTONS: readonly (readonly [number, number, Ramp])[] = [
  [13, 4, R.sun],
  [17, 5, R.leaf],
  [13, 8, R.tile],
  [17, 9, R.sun],
];

// 가구 위에 놓는 것 --------------------------------------------------------------------------------------

const PILE: readonly (readonly [ramp: Ramp, from: number, to: number])[] = [
  [R.tarpRed, 0, 13],
  [R.sun, 1, 12],
  [R.paint, 0, 11],
];
/** 눕혀 쌓은 책의 등. 책마다 두 텍셀이고 맨 위에 안경이 얹혔다 */
const spines =
  (paper: boolean): Paint =>
  (x, y, [w]) => {
    const [ramp, from, to] = PILE[Math.floor(y / 2)] ?? [R.wood, 0, 0];
    if (y === 6) return x > 3 && x < 10 && x !== 6 ? flat(R.frame, 2, 2, 0.3) : null;
    const at = paper ? w - 1 - x : x;
    if (at < from || at > to) return null;
    if (paper && at > from && at < to && y % 2 === 0) return flat(R.tarpCream, 6, -1);
    return flat(at === from + 2 || at === to - 2 ? R.tarpCream : ramp, y % 2 ? 7 : 4, 1, 0.7);
  };
const tops: Record<string, Faces> = {
  'tv.box': {
    front(x, y, [w, h]) {
      const edge = box(x, y, w, h);
      if (edge === 0) return flat(R.tarpRed, y ? 6 : 3, 2, 0.4);
      // 오른쪽에 손잡이 둘과 스피커
      if (x > 11) {
        if (x >= 13 && (y === 9 || y === 7)) return metal(8, 4);
        return flat(R.tarpRed, y < 6 && y % 2 ? 2 : 5, 0, 0.5);
      }
      const glass = box(x, y, 10, 10, 2, 1.5);
      if (glass < 0.6) return flat(R.frame, 1, -2, 0.4);
      // 창밖 바다를 비추는 옛 방송. 가로줄이 지나간다
      const line = y === 8 ? 0.15 : 0;
      const sun = Math.hypot(x - 7, y - 7) < 1.8;
      if (sun) return { ...flat(R.lit, 8, 0, 0.1), glow: 0.95 };
      return {
        ...flat(R.paint, y < 5 ? ((x + y) % 3 ? 5 : 8) : 7, 0, 0.1),
        glow: (y < 5 ? 0.55 : 0.75) + line,
      };
    },
    top: (x, z, [w, , d]) => flat(R.tarpRed, box(x, z, w, d) === 0 ? 7 : z > 6 && x % 2 ? 3 : 5, 0, 0.5),
    side: (z, y, [, h, d]) =>
      box(z, y, d, h) > 1 && y % 2 && z > 5
        ? flat(R.tarpRed, 1, -2)
        : plainSide(R.tarpRed, 0, 0.5)(z, y, [0, h, d]),
    // 뒤로 불룩한 검은 통, 바람구멍, 전선
    back(x, y, [w, h]) {
      const edge = box(x, y, w, h);
      if (edge < 2) return flat(R.tarpRed, edge ? 5 : 7, 2, 0.4);
      const bulge = box(x, y, 8, 7, 4, 3);
      if (bulge < 0) return flat(R.tarpRed, x % 2 ? 2 : 4, -1, 0.5);
      if (bulge === 0) return flat(R.frame, 6, 3, 0.5);
      return y === 6 && x > 6 && x < 10 ? metal(8, 5) : flat(R.frame, 2, 4, 0.5);
    },
  },
  'tv.aerial': {
    front(x, y) {
      if (y === 0 && x > 3 && x < 7) return flat(R.frame, 5);
      const reach = Math.abs(x - 5);
      return Math.abs(reach - y * 0.9) < 0.6 ? metal(y === 5 ? 8 : 6, 1) : null;
    },
  },
  'cactus.pot': {
    front(x, y) {
      // 깡통에 심은 선인장, 꼭대기에 꽃 한 송이
      if (y < 5) {
        if (x < 1 || x > 6) return null;
        return y === 4 ? metal(8) : flat(R.tarpRed, y === 2 ? 8 : x < 3 ? 6 : 4, 2, 0.3);
      }
      if (y >= 12) return x >= 3 && x <= 4 + (y === 12 ? 1 : 0) ? flat(R.signPlum, 8, 3) : null;
      const trunk = x >= 2 && x <= 5;
      const arm =
        (x <= 1 && y >= 8 && y <= 10 && !(x === 0 && y === 8)) ||
        (x >= 6 && y >= 6 && y <= 8 && !(x === 7 && y === 6));
      if (!trunk && !arm) return null;
      return flat(R.leaf, trunk && x === 3 && y % 2 ? 8 : x === 5 || x === 7 ? 3 : 5, 2);
    },
  },
  'books.pile': {
    front: spines(false),
    back: spines(true),
    side: (z, y) =>
      y === 6 ? null : flat(y % 2 ? (PILE[y >> 1]?.[0] ?? R.sun) : R.tarpCream, y % 2 ? 6 : z % 2 ? 5 : 6),
    top(x, z, [, , d]) {
      if (x > 11) return null;
      // 안경과 표지의 달
      if (
        z > 1 &&
        z < 5 &&
        x > 2 &&
        x < 11 &&
        (z === 2 || z === 4 || x === 3 || x === 6 || x === 7 || x === 10)
      )
        return flat(R.frame, 1, 3, 0.3);
      return flat(R.paint, box(x, z, 12, d) === 0 ? 7 : 5, 0, 0.7);
    },
  },
};

// 벽에 거는 것 -----------------------------------------------------------------------------------------

const walls: Record<string, Faces> = {
  'poster.paper': {
    // 소금 고속도로의 옛 관광 포스터: 큰 해, 겹친 산, 멀어지는 길
    front(x, y, [w, h]) {
      const curl = (x === w - 1 && y < 2) || (x === 0 && y === h - 1);
      if (curl) return null;
      if ((x === 1 || x === w - 2) && y === h - 1) return flat(R.tarpRed, 7, 4, 0.3);
      if (box(x, y, w, h) === 0) return flat(R.tarpCream, 7, 1);
      if (y < 5) return y === 3 && x > 2 && x < 13 ? flat(R.tarpRed, x % 3 ? 4 : 7) : flat(R.tarpCream, 7);
      if (y < 11) {
        const half = 5.4 - (y - 5) * 0.85;
        const off = Math.abs(x - 7.5);
        if (off < 0.8 && y % 2) return flat(R.sun, 8);
        return off < half ? flat(R.frame, 3) : flat(R.sun, y > 9 ? 6 : 5);
      }
      if (y < 13 + Math.round(1.6 * Math.sin(x * 0.9 + 1))) return flat(R.signPlum, 4);
      if (Math.hypot(x - 9, y - 15.5) < 3.7) return flat(R.tarpCream, y % 3 ? 8 : 6);
      return flat(R.tarpRed, y > 18 ? 4 : 6);
    },
  },
  'clock.dial': {
    // 바퀴 덮개로 만든 시계. 네 시 정각
    front(x, y) {
      const [dx, dy] = [x - 7, y - 7];
      const r = Math.hypot(dx, dy);
      if (r > 7.4) return null;
      if (r > 5.9) return metal(dy > dx ? 8 : 4, 4);
      if (r < 0.8) return brass(8);
      const minute = Math.abs(dx) < 0.6 && dy > 0 && r < 5;
      const hour = dx > 0 && Math.abs(dy + dx * 0.58) < 0.7 && r < 3.8;
      if (minute || hour) return flat(R.frame, 1, 2);
      const tick = r > 4.7 && (Math.abs(dx) < 0.6 || Math.abs(dy) < 0.6);
      return tick ? flat(R.tarpRed, 5) : flat(R.tarpCream, r > 5 ? 6 : 8, 0, 0.5);
    },
  },
  'guitar.body': {
    front(x, y) {
      const dx = x - 6.5;
      const off = Math.abs(dx);
      // 머리와 줄감개
      if (y > 33) {
        if (off < 2) return flat(R.wood, y === 38 ? 7 : 4, 2, 0.4);
        return off < 3 && y % 2 ? metal(8) : null;
      }
      if (y > 18) return off < 1 ? flat(y % 3 ? R.wood : R.zinc, y % 3 ? (dx < 0 ? 4 : 2) : 7, 3, 0.4) : null;
      // 아래가 넓고 허리가 잘록한 통
      const half =
        y < 11
          ? Math.sqrt(Math.max(0, 1 - ((y - 5.5) / 6) ** 2)) * 7
          : Math.sqrt(Math.max(0, 1 - ((y - 14) / 5) ** 2)) * 5.3;
      const wide = Math.max(half, y > 8 && y < 13 ? 4.3 : 0);
      if (off > wide) return null;
      if (y === 4 && off < 3) return flat(R.wood, 1, 3);
      if (off < 1 && y > 4) return flat(R.tarpCream, dx < 0 ? 7 : 5, 1);
      const hole = Math.hypot(dx, y - 11);
      if (hole < 2.6) return dark(0);
      if (hole < 3.5) return flat(R.tarpRed, 6);
      if (off > wide - 1.1) return flat(R.wood, 3, 2, 0.3);
      return flat(R.sun, dx < -1 && y > 6 ? 7 : y % 5 === 0 ? 5 : 6, 1, 0.25);
    },
  },
};

export const MORE: Readonly<Record<string, Faces>> = {
  ...desk,
  ...armchair,
  ...cabinet,
  ...small,
  ...machines,
  ...tops,
  ...walls,
};
