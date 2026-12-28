/** 캠핑카의 겉. 옆면, 뒷면, 앞면, 지붕, 바퀴. 창 안의 불빛은 발광으로만 넣는다 */
import { CAMPER, insideCamper } from '@caravan/shared';
import type { Asset } from '../kit/asset.ts';
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const BODY = 4;
const [W, H] = CAMPER.size;
const D = CAMPER.depth;
const f = createField(512, 256, 41);

interface Area {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** 모서리를 둥글린 네모의 가장자리까지 거리. 안쪽이 양수 */
export function within({ x, y, w, h }: Area, u: number, v: number, round: number): number {
  const [dx, dy] = [Math.min(u - x, x + w - 1 - u), Math.min(v - y, y + h - 1 - v)];
  if (dx >= round || dy >= round) return Math.min(dx, dy);
  return round - Math.round(Math.hypot(round - dx, round - dy));
}

/** 칠한 철판. y는 땅에서의 높이, sweep은 띠가 올라간 양 */
function enamel(u: number, y: number, sweep: number, rust = 60): Texel {
  const h = y - sweep;
  const [ramp, base] =
    h >= 47
      ? ([R.tarpCream, BODY + 2] as const)
      : h >= 40
        ? ([R.sun, BODY + 1] as const)
        : h >= 38
          ? ([R.tarpCream, BODY + 2] as const)
          : ([R.paint, BODY] as const);
  // 가장자리와 아랫단부터 칠이 일어난다
  const low = Math.max(0, 24 - y) / 24;
  const worn = f.patches(u + rust, y, 32, 3) + low * 0.17;
  if (worn > 0.74) return { ramp: R.rust, step: BODY - (worn > 0.8 ? 1 : 0), height: -1, rough: 0.95 };
  const dirt = f.patches(u, y + 40, 64, 8) + low * 0.1;
  return {
    ramp,
    step: base - (dirt > 0.6 ? 1 : 0) + (dirt < 0.34 ? 1 : 0) + (worn > 0.71 ? 1 : 0),
    height: 0,
    rough: dirt > 0.6 ? 0.7 : 0.42,
  };
}

/** 창 안의 풍경. lu, lv는 유리의 왼쪽 위에서 잰다 */
type Room = (lu: number, lv: number, w: number, h: number) => Texel;
const glowing = (step: number, glow: number): Texel => ({ ramp: R.lit, step, rough: 0.2, glow });

/** 등에서 멀어질수록 단계로 어두워지는 벽 */
function wall(lu: number, lv: number, lampU: number, lampV: number): Texel {
  const far = Math.hypot(lu - lampU, (lv - lampV) * 1.3);
  return far < 5
    ? glowing(8, 1)
    : far < 12
      ? glowing(7, 0.9)
      : far < 22
        ? glowing(6, 0.78)
        : glowing(5, 0.66);
}
/** 양쪽으로 묶은 커튼. 아래로 갈수록 좁아진다 */
function curtain(lu: number, lv: number, w: number, h: number): Texel | null {
  const side = Math.min(lu, w - 1 - lu);
  const wide = 8 - Math.round(4 * Math.sin((Math.PI * Math.min(1, lv / (h * 0.75))) / 2));
  if (side >= wide) return null;
  return { ramp: R.sun, step: side % 3 === 2 ? 3 : 5, rough: 0.9, glow: side % 3 === 2 ? 0.34 : 0.5 };
}
const shade = (): Texel => ({ ramp: R.lit, step: 1, rough: 0.8, glow: 0.35 });

const bedroom: Room = (lu, lv, w, h) => {
  const drawn = curtain(lu, lv, w, h);
  if (drawn) return drawn;
  // 창턱에 앉은 고양이와 책 더미
  const up = h - 1 - lv;
  const [cx, cy] = [lu - 25, up];
  const cat =
    (Math.hypot(cx, (cy - 3) * 0.9) < 4.4 && cy >= 0) ||
    Math.hypot(cx + 2, cy - 9) < 2.7 ||
    ((cx === -4 || cx === 0) && cy >= 11 && cy <= 12) ||
    (cy <= 1 && cx > 3 && cx < 9);
  const books = lu > 10 && lu < 18 && up < 5 && !(up === 4 && lu > 15);
  if (cat || books) return shade();
  return wall(lu, lv, 15, 4);
};
/** 둘째 차: 늘어진 화분과 세워 둔 기타 */
const musician: Room = (lu, lv, w, h) => {
  const drawn = curtain(lu, lv, w, h);
  if (drawn) return drawn;
  const up = h - 1 - lv;
  const guitar =
    Math.hypot(lu - 28, up - 3) < 4.2 ||
    Math.hypot(lu - 28, up - 8) < 2.9 ||
    (Math.abs(lu - 28) < 1 && up < 20);
  const strand = [11, 13, 16].some((x, i) => lu === x + (lv % 4 === 1 ? 1 : 0) && lv < 8 + i * 3);
  const pot = lv < 4 && lu > 9 && lu < 19;
  if (guitar || strand || pot) return shade();
  return wall(lu, lv, 24, 5);
};
/** 셋째 차: 반쯤 내린 가림천과 책상 등 */
const reader: Room = (lu, lv, _w, h) => {
  const up = h - 1 - lv;
  if (lv < 9)
    return { ramp: R.sun, step: lv === 8 ? 3 : lv % 3 ? 5 : 4, rough: 0.9, glow: lv === 8 ? 0.3 : 0.5 };
  const lamp =
    (up < 1 && lu > 8 && lu < 16) ||
    (lu === 12 && up < 8) ||
    (up >= 7 && up < 11 && Math.abs(lu - 14) < 11 - up);
  const books = up < 8 && lu > 24 && lu < 36 && up < 5 + ((lu >> 1) % 3) && lu % 4 !== 0;
  if (lamp || books) return shade();
  return wall(lu, lv, 15, h - 6);
};
const kitchen: Room = (lu, lv, w, h) => {
  const up = h - 1 - lv;
  // 위에는 접힌 가림천, 아래에는 주전자와 병, 화분
  if (lv < 5) return { ramp: R.sun, step: lv === 4 ? 3 : 6, rough: 0.9, glow: lv === 4 ? 0.3 : 0.55 };
  const kettle =
    (Math.hypot(lu - 11, (up - 3) * 1.15) < 4.6 && up < 7) ||
    (up >= 7 && up < 9 && lu >= 10 && lu <= 12) ||
    (up >= 3 && up <= 6 && lu - 15 === up - 3);
  const bottle = (lu >= 22 && lu <= 24 && up < 7) || (lu === 23 && up < 10);
  const jar = lu >= 27 && lu <= 30 && up < 5;
  const pot = lu >= 34 && lu <= 38 && up < 4;
  const leaves = up >= 4 && up < 11 && Math.abs(lu - 36) <= 3 - Math.abs(up - 7) / 2 && (lu + up) % 3 !== 0;
  if (kettle || bottle || jar || pot || leaves) return shade();
  return wall(lu, lv, Math.floor(w / 2) - 3, 6);
};
const ledge = (lv: number): Texel | null =>
  lv < 5 ? { ramp: R.sun, step: lv === 4 ? 3 : 6, rough: 0.9, glow: lv === 4 ? 0.3 : 0.55 } : null;
/** 매달린 국자와 냄비, 컵 */
const pans: Room = (lu, lv, w, h) => {
  const up = h - 1 - lv;
  const hung =
    (lu === 8 && lv < 11) ||
    Math.hypot(lu - 8, lv - 12) < 2.4 ||
    (lu === 15 && lv < 9) ||
    Math.hypot(lu - 15, lv - 11) < 3;
  const pot =
    (lu >= 24 && lu <= 34 && up < 6) ||
    (lu >= 22 && lu <= 36 && up === 4) ||
    (up === 7 && lu > 27 && lu < 31);
  const cup = lu >= 4 && lu <= 7 && up < 4;
  if (lv >= 5 && (hung || pot || cup)) return shade();
  return ledge(lv) ?? wall(lu, lv, Math.floor(w / 2) + 4, 7);
};
/** 창턱의 다육이 셋과 라디오 */
const garden: Room = (lu, lv, w, h) => {
  const up = h - 1 - lv;
  const radio = (lu >= 5 && lu <= 16 && up < 7) || (lu - 15 === up - 7 && up >= 7 && up < 13);
  const plants = [23, 30, 37].some(
    (x, i) =>
      (Math.abs(lu - x) < 2 && up < 4) ||
      (up >= 4 && up < 7 + i * 2 && Math.abs(lu - x) <= 2 && (lu + up) % 2 === 0),
  );
  if (lv >= 5 && (radio || plants)) return shade();
  return ledge(lv) ?? wall(lu, lv, Math.floor(w / 2) - 2, 6);
};
/** 몸에 그린 그림. 문양이 있는 텍셀의 단계 */
type Emblem = (u: number, y: number) => number | undefined;
const moonlit: Emblem = (u, y) => {
  if (Math.hypot(u - 74.5, y - 60.5) < 7.6 && Math.hypot(u - 78, y - 62.5) >= 6.4) return 5;
  if ((u === 83 && y >= 64 && y <= 66) || (y === 65 && u >= 82 && u <= 84)) return 6;
  return undefined;
};
const sunrise: Emblem = (u, y) => {
  const [dx, dy] = [u - 74.5, y - 56];
  const r = Math.hypot(dx, dy);
  if (dy < 0) return undefined;
  if (r < 4.6) return 6;
  const ray = Math.abs(((Math.atan2(dy, dx) / Math.PI) * 6) % 1);
  return r > 6 && r < 9.4 && (ray < 0.2 || ray > 0.8) ? 5 : undefined;
};
const bolt: Emblem = (u, y) => {
  const [dx, dy] = [u - 74, y - 61];
  if (Math.abs(dy) > 8) return undefined;
  const middle = dy > 1 ? (dy - 2) * 0.6 : dy < -1 ? (dy + 2) * 0.6 : 0;
  return Math.abs(dx - middle) < (Math.abs(dy) <= 1 ? 4 : 2.4 - Math.abs(dy) * 0.12) ? 5 : undefined;
};

/** 차마다 다른 것: 녹이 슨 자리, 녹물, 창 안의 살림, 그림 */
interface Make {
  readonly rust: number;
  readonly weep: number;
  readonly bed: Room;
  /** 창틀의 가운데 살 */
  readonly bar: number;
  readonly kitchen: Room;
  readonly emblem: Emblem;
  readonly patched: boolean;
}

const bunk: Room = (lu, lv, w, h) => {
  const up = h - 1 - lv;
  if (up < 3 && lu > 3 && lu < w - 6) return shade();
  if (lu < 4 || lu > w - 5) return { ramp: R.sun, step: 4, rough: 0.9, glow: 0.35 };
  const base = wall(lu, lv, w - 9, 3);
  return { ...base, step: base.step - 1, glow: (base.glow ?? 0) * 0.62 };
};
/** 운전석은 꺼져 있다. 뒤 칸의 빛이 의자 등받이만 비춘다 */
const cab: Room = (lu, lv, _w, h) => {
  const up = h - 1 - lv;
  const seat = lu < 9 && up < 11 - (lu < 2 || lu > 7 ? 2 : 0);
  if (seat) return { ramp: R.glass, step: 1, rough: 0.8 };
  if (lu < 12) return glowing(4, 0.3);
  const glare = (lu + lv) % 23 < 3;
  return { ramp: R.glass, step: glare ? 6 : 3, rough: 0.12 };
};

function framed(area: Area, u: number, y: number, round: number, room: Room, bar = 0): Texel | null {
  const edge = within(area, u, y, round);
  if (edge < -2) return null;
  // 고무 테, 알루미늄 틀, 유리
  if (edge < -1) return { ramp: R.frame, step: 2, height: -1, rough: 0.9 };
  if (edge < 1) return { ramp: R.zinc, step: edge < 0 ? 5 : 6, height: 3, rough: 0.3 };
  const [lu, lv] = [u - area.x - 1, area.y + area.h - 2 - y];
  if (bar && Math.abs(lu - bar) < 1) return { ramp: R.zinc, step: 5, height: 2, rough: 0.35 };
  return room(lu, lv, area.w - 2, area.h - 2);
}

function door(u: number, y: number): Texel | null {
  const { door: area } = CAMPER;
  const edge = within(area, u, y, 4);
  if (edge < -1) return null;
  if (edge < 0) return { ramp: R.frame, step: 1, height: -3, rough: 0.9 };
  const [lu, up] = [u - area.x, y - area.y];
  // 위쪽 둥근 창
  const [cx, cy] = [lu - 13.5, up - 47];
  const r = Math.hypot(cx, cy);
  if (r < 9.6) {
    if (r > 7.4) return { ramp: R.zinc, step: r > 8.6 ? 5 : 6, height: 3, rough: 0.3 };
    if (Math.abs(cx) < 1 || Math.abs(cy) < 1) return { ramp: R.zinc, step: 4, height: 2, rough: 0.4 };
    return wall(cx + 8, 8 - cy, 12, 3);
  }
  if (lu >= 22 && lu <= 24 && up >= 28 && up <= 33)
    return { ramp: R.zinc, step: up === 28 ? 2 : 7, height: 4, rough: 0.25 };
  if ((up === 12 || up === 50) && lu < 3) return { ramp: R.steel, step: 3, height: 3, rough: 0.5 };
  // 아래쪽 발길에 닳은 판
  if (within({ x: 4, y: 4, w: 20, h: 18 }, lu, up, 2) >= 0) {
    const rim = within({ x: 4, y: 4, w: 20, h: 18 }, lu, up, 2) === 0;
    const scuff = f.patches(u, y, 16, 22) > 0.58;
    return { ramp: R.steel, step: rim ? 3 : scuff ? 6 : 5, height: rim ? -2 : 0, rough: 0.4 };
  }
  const chip = f.patches(u, y, 32, 23) > 0.7;
  return chip
    ? { ramp: R.rust, step: BODY, height: -1, rough: 0.95 }
    : { ramp: R.sun, step: BODY + (edge < 2 ? 1 : 0), height: edge < 2 ? 1 : 0, rough: 0.5 };
}

/** 창과 덮개 밑으로 흐른 녹물 */
function weep(u: number, y: number, salt: number): number {
  const { windows, awning } = CAMPER;
  const from = [
    { ...windows.bed, y: windows.bed.y - 2 },
    { ...windows.kitchen, y: windows.kitchen.y - 2 },
    { ...windows.bunk, y: windows.bunk.y - 2 },
    { x: awning.x, w: awning.w, y: awning.y - 3 },
  ];
  return Math.max(
    0,
    ...from.map(({ x, w, y: top }) => {
      if (u < x || u >= x + w || y >= top) return 0;
      const column = u >> 1;
      if (f.hash(column, top, 31 + salt) > 0.11) return 0;
      return Math.max(0, 1 - (top - y) / (8 + 22 * f.hash(column, top, 32 + salt)));
    }),
  );
}

const FIRST: Make = {
  ...{ rust: 60, weep: 0, bar: 21, patched: true },
  ...{ bed: bedroom, kitchen, emblem: moonlit },
};
const MAKES: readonly Make[] = [
  FIRST,
  { rust: 214, weep: 10, bar: 0, patched: false, bed: musician, kitchen: pans, emblem: sunrise },
  { rust: 377, weep: 20, bar: 21, patched: true, bed: reader, kitchen: garden, emblem: bolt },
];

export function side(u: number, v: number, make = FIRST): Texel | null {
  const y = H - 1 - v;
  // 윤곽에 걸친 텍셀까지 칠한다. 안쪽만 칠하면 뒤의 껍질과 사이가 벌어진다
  const touches = [0, 1].some((du) => [0, 1].some((dy) => insideCamper(u + du, y + dy)));
  if (!touches) return null;
  const { wheels, wheel, windows } = CAMPER;
  for (const x of wheels) {
    const r = Math.hypot(u + 0.5 - x, y + 0.5 - wheel.radius);
    if (r < wheel.arch) return null;
    if (r < wheel.arch + 2) return { ramp: R.frame, step: r < wheel.arch + 1 ? 3 : 5, height: 4, rough: 0.8 };
  }
  // 앞으로 갈수록 띠가 한 번 내려앉는다
  const slope = Math.min(1, Math.max(0, (u - 186) / 22));
  const sweep = Math.round((1 - slope * slope * (3 - 2 * slope)) * 0 - slope * slope * (3 - 2 * slope) * 6);

  const opening =
    door(u, y) ??
    framed(windows.bed, u, y, 5, make.bed, make.bar) ??
    framed(windows.kitchen, u, y, 4, make.kitchen) ??
    framed(windows.bunk, u, y, 5, bunk) ??
    framed(windows.cab, u, y, 3, cab);
  if (opening) return opening;

  // 등: 뒤는 붉고 앞은 꺼져 있다. 지붕 가의 작은 차폭등
  if (u >= 4 && u <= 7 && y >= 28 && y <= 36)
    return y >= 33
      ? { ramp: R.tarpRed, step: 7, height: 3, rough: 0.2, glow: 0.7 }
      : { ramp: R.sun, step: 5, height: 3, rough: 0.2 };
  // 전조등은 앞면에 있다. 옆에는 방향등만
  if (within({ x: 274, y: 29, w: 6, h: 5 }, u, y, 1) >= 0)
    return { ramp: R.sun, step: y === 29 ? 3 : 6, height: 3, rough: 0.2 };
  for (const x of [24, 76, 212])
    if (u >= x && u < x + 4 && y >= 99 && y <= 100)
      return { ramp: R.sun, step: 7, height: 3, rough: 0.2, glow: 0.8 };

  // 앞 범퍼와 옆 발판
  if (y < 20 && u > 262) return { ramp: R.zinc, step: y === 19 ? 6 : y < 15 ? 3 : 5, height: 4, rough: 0.35 };
  if (y < 17 && u > 80 && u < 222)
    return { ramp: R.steel, step: y === 16 ? 6 : y === 13 ? 2 : 4, height: y === 16 ? 3 : 1, rough: 0.5 };

  // 배관 덮개, 냉장고 환기창, 덧댄 골판
  const vent = within({ x: 102, y: 23, w: 20, h: 11 }, u, y, 2);
  if (vent >= 0)
    return {
      ramp: R.zinc,
      step: vent === 0 ? 5 : y % 3 === 0 ? 1 : 4,
      height: vent === 0 ? 2 : y % 3 ? 1 : -3,
      rough: 0.5,
    };
  const patch = within({ x: 18, y: 20, w: 24, h: 17 }, u, y, 1);
  if (make.patched && patch >= 0) {
    const screw =
      patch >= 1 &&
      patch <= 2 &&
      (u % 10 < 2 || y % 11 < 2) &&
      within({ x: 20, y: 22, w: 20, h: 13 }, u, y, 0) < 1;
    const wave = [-2, 0, 2, 2, 0, -2][u % 6] ?? 0;
    if (screw) return { ramp: R.steel, step: 2, height: 4, rough: 0.4 };
    return {
      ramp: R.zinc,
      step: patch === 0 ? 3 : BODY + (wave < 0 ? -1 : 1),
      height: 2 + wave,
      rough: 0.45,
    };
  }
  const hatch = within({ x: 190, y: 22, w: 24, h: 15 }, u, y, 2);
  if (hatch === 0) return { ramp: R.paint, step: 1, height: -3, rough: 0.9 };
  if (hatch > 0 && u >= 200 && u <= 203 && y === 34) return { ramp: R.zinc, step: 6, height: 3, rough: 0.3 };

  const drawn = make.emblem(u, y);
  if (drawn !== undefined) return { ramp: R.sun, step: drawn, rough: 0.5 };

  const paint = enamel(u, y, sweep, make.rust);
  // 지붕 물받이와 판의 이음매. 리벳은 이음매 옆에만 둔다
  if (y >= 95 && y <= 96 && u > 6 && u < 258)
    return { ramp: R.zinc, step: y === 96 ? 6 : 2, height: y === 96 ? 4 : -2, rough: 0.4 };
  const seams = [12, 142, 188, 220];
  if (y > 20 && y < 95 && seams.includes(u)) return { ...paint, step: paint.step - 3, height: -4 };
  if (y > 20 && y < 95 && seams.includes(u - 2) && y % 9 === 4)
    return { ...paint, step: paint.step + 1, height: 4 };
  if (sweep === 0 && y === 40) return { ...paint, height: 2 };
  // 우그러진 자리
  const dent = Math.hypot((u - 128) / 1.6, y - 30) < 4 ? -2 : 0;
  const stain = weep(u, y, make.weep);
  if (stain > 0.55) return { ramp: R.rust, step: BODY + 1, height: 0, rough: 0.8 };
  return { ...paint, step: paint.step - (stain > 0.2 ? 1 : 0), height: (paint.height ?? 0) + dent };
}

/** 지붕: 이어 붙인 판과 덧바른 방수칠 */
function roof(u: number, v: number): Texel {
  const seam = u % 64 === 0 || v % 128 === 0;
  const tar =
    f.patches(u, v, 32, 12) > 0.66 || (u % 64 > 60 || u % 64 < 4 ? f.patches(u, v, 16, 13) > 0.5 : false);
  if (seam) return { ramp: R.tarpCream, step: 1, height: -3, rough: 0.95 };
  if (tar) return { ramp: R.frame, step: BODY, height: 1, rough: 0.95 };
  const grime = f.patches(u, v, 64, 14);
  return { ramp: R.tarpCream, step: BODY + (grime > 0.56 ? -1 : 0), rough: 0.7 };
}

/** 뒷면. u는 안쪽에서 길 쪽으로 */
function tail(u: number, v: number): Texel | null {
  const y = H - 1 - v;
  const pane = framed({ x: 34, y: 54, w: 36, h: 22 }, u, y, 5, bedroom);
  if (pane) return pane;
  // 지붕으로 오르는 사다리
  const rung = u >= 80 && u <= 90 && y > 22;
  if (rung && (u < 82 || u > 88)) return { ramp: R.zinc, step: 6, height: 5, rough: 0.3 };
  if (rung && y % 9 < 2) return { ramp: R.zinc, step: y % 9 ? 7 : 3, height: 5, rough: 0.3 };
  for (const x of [6, 88])
    if (u >= x && u < x + 5 && y >= 28 && y <= 38)
      return { ramp: R.tarpRed, step: 7, height: 3, rough: 0.2, glow: 0.7 };
  if (y < 20) return { ramp: R.zinc, step: y === 19 ? 6 : 4, height: 4, rough: 0.4 };
  const plate = within({ x: 40, y: 25, w: 24, h: 10 }, u, y, 1);
  if (plate >= 0)
    return {
      ramp: R.tile,
      step: plate === 0 ? 3 : y > 27 && y < 32 && u % 5 < 3 && u > 42 ? 2 : 6,
      height: 1,
      rough: 0.5,
    };
  // 옆면 모서리의 녹이 돌아 들어온다
  if (y > 50 && y < 76 && u > D - 4 - 12 * f.patches(u, y, 16, 28))
    return { ramp: R.rust, step: BODY, height: -1, rough: 0.95 };
  return enamel(u + 300, y, 0);
}

/** 앞면. 앞유리와 흡기 창살 */
function nose(u: number, v: number): Texel | null {
  const y = H - 1 - v;
  const pane = within({ x: 7, y: 50, w: 86, h: 19 }, u, y, 3);
  if (pane >= 0) {
    if (pane === 0 || Math.abs(u - 49.5) < 1) return { ramp: R.frame, step: 3, height: 2, rough: 0.8 };
    return { ramp: R.glass, step: (u + y) % 37 < 6 ? 5 : 3, rough: 0.12 };
  }
  for (const x of [8, 80]) {
    const lamp = within({ x, y: 26, w: 12, h: 12 }, u, y, 5);
    if (lamp >= 0) return { ramp: R.tile, step: lamp === 0 ? 2 : 6, height: 3, rough: 0.12 };
  }
  if (within({ x: 26, y: 24, w: 48, h: 14 }, u, y, 2) >= 0)
    return { ramp: R.frame, step: y % 3 === 0 ? 1 : 5, height: y % 3 ? 2 : -3, rough: 0.6 };
  if (y < 20) return { ramp: R.zinc, step: y === 19 ? 6 : 4, height: 4, rough: 0.35 };
  // 침대칸 앞: 가로 이음매와 차폭등, 돌에 맞아 벗겨진 자리
  if (y > 72) {
    if (y >= 95 && y <= 97 && [22, 49, 76].some((x) => u >= x && u < x + 4))
      return { ramp: R.sun, step: 7, height: 3, rough: 0.2, glow: 0.8 };
    if (y === 80 || u === 34 || u === 66) return { ramp: R.tarpCream, step: 2, height: -4, rough: 0.9 };
    if (f.patches(u, y, 16, 27) > 0.68) return { ramp: R.rust, step: BODY, height: -1, rough: 0.95 };
  }
  return enamel(u + 420, y, -6);
}

function wheel(u: number, v: number): Texel | null {
  const [x, y] = [u + 0.5 - 16, v + 0.5 - 16];
  const r = Math.hypot(x, y);
  if (r > 14) return null;
  if (r > 8.6)
    return { ramp: R.frame, step: r > 12.6 ? 1 : r > 9.6 ? 2 : 1, height: r > 12.6 ? 0 : 1, rough: 0.95 };
  if (r > 7.2) return { ramp: R.zinc, step: 6, height: 3, rough: 0.35 };
  const turn = Math.round((Math.atan2(y, x) / (Math.PI * 2)) * 6) * ((Math.PI * 2) / 6);
  const bolt = Math.hypot(x - Math.cos(turn) * 5, y - Math.sin(turn) * 5) < 1.1;
  if (r < 2.4) return { ramp: R.sun, step: 5, height: 4, rough: 0.4 };
  if (bolt) return { ramp: R.frame, step: 1, height: -3, rough: 0.8 };
  return { ramp: R.zinc, step: f.patches(u, v, 16, 6) > 0.55 ? 3 : 4, height: 1, rough: 0.5 };
}

const piece = (
  id: string,
  size: readonly [number, number],
  at: (u: number, v: number) => Texel | null,
  relief = 0.35,
): Asset =>
  defineAsset({ id: `camper/${id}`, size, maps: { relief }, paint: (pb, rough) => paintTile(pb, rough, at) });

export default [
  ...MAKES.map((make, i) => piece(i ? `side-${i + 1}` : 'side', [W, H], (u, v) => side(u, v, make))),
  piece('roof', [256, 128], roof),
  piece('tail', [D, H], tail),
  piece('nose', [D, H], nose),
  piece('wheel', [32, 32], wheel),
];
