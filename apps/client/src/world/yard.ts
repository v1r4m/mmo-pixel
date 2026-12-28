import type { Exterior, YardPatch } from '@caravan/shared';
import { CAMPER, loadAt, TEXELS_PER_METER, YARD_SHEET } from '@caravan/shared';
import type { BufferGeometry } from 'three/webgpu';
import type { Vec } from '../engine/geometry.ts';
import { Quads } from '../engine/geometry.ts';

const M = 1 / TEXELS_PER_METER;
/** 옆면 그림의 텍셀 자리를 차의 미터 자리로 */
const X = (texel: number): number => (texel - CAMPER.size[0] / 2) * M;
const TOP = CAMPER.profile[5]?.[1] ?? 0;

type Item = keyof typeof CAMPER.load;
/** 짐은 같은 그림을 얇게 겹쳐 두께를 만든다. 위에서 내려다봐도 틈이 보이지 않는 간격이다 */
const SLICE = 0.08;
/** 왼쪽 끝 텍셀, 지붕 위 높이(텍셀), 앞면의 z, 겹 수 */
type Stow = readonly [Item, x: number, y: number, z: number, slices: number];
/** 지붕의 다섯 자리의 왼쪽 끝. 한 자리의 짐은 40텍셀을 넘지 않는다 */
const BERTHS = [20, 62, 104, 146, 188] as const;
/** 한 자리에 싣는 짐. 차례는 `Exterior.roof`의 번호 */
export const PILES: readonly (readonly Stow[])[] = [
  [],
  [['bundle', 0, 0, -0.6, 14]],
  [
    ['crate', 4, 0, -0.7, 9],
    ['can', 9, 18, -0.8, 4],
  ],
  [
    ['tire', 0, 0, -1.1, 4],
    ['tire', 16, 0, -0.75, 4],
  ],
  [
    ['plant', 0, 0, -1.1, 5],
    ['plant', 12, 0, -0.75, 5],
  ],
  [
    ['trunk', 3, 0, -0.8, 9],
    ['trunk', 9, 13, -1, 6],
  ],
  [
    ['cooler', 0, 0, -0.9, 8],
    ['can', 24, 0, -0.8, 4],
  ],
  [
    ['dish', 0, 0, -1.9, 1],
    ['trunk', 14, 0, -0.9, 8],
  ],
  [['solar', 0, 0, -0.7, 1]],
  [['bike', 0, 0, -0.8, 2]],
  [['drum', 2, 0, -0.75, 6]],
  [['mats', 6, 0, -0.6, 12]],
];

export function luggage(roof: Exterior['roof']): BufferGeometry {
  const quads = new Quads();
  const h = CAMPER.loadHeight;
  roof.forEach((pile, berth) => {
    for (const [item, x, lift, z, slices] of PILES[pile] ?? []) {
      const [w, u] = [CAMPER.load[item], loadAt(item)];
      const left = (BERTHS[berth] ?? 0) + x;
      if (item === 'solar') {
        // 해를 보고 뒤로 누웠다. 얇아서 겹칠 두께가 없다
        const y = (TOP + lift) * M;
        leaning(quads, [u, 0, w, h], [X(left), y, z], [X(left), y + h * M * 0.75, z - h * M * 0.7]);
        continue;
      }
      for (let i = 0; i < slices; i++)
        upright(quads, [u, 0, w, h], [X(left), (TOP + lift) * M, z - i * SLICE]);
    }
  });
  return quads.build();
}

type Rect = readonly [u: number, v: number, w: number, h: number];
const corners = ([u, v, w, h]: Rect) =>
  [
    [u * M, v * M],
    [(u + w) * M, v * M],
    [(u + w) * M, (v + h) * M],
    [u * M, (v + h) * M],
  ] as const;
/** 앞을 보는 그림. at은 왼쪽 아래, m */
function upright(quads: Quads, rect: Rect, [x, y, z]: Vec): void {
  const [r, t] = [x + rect[2] * M, y + rect[3] * M];
  quads.add(
    [
      [x, y, z],
      [r, y, z],
      [r, t, z],
      [x, t, z],
    ],
    corners(rect),
  );
}
/** 앞 모서리 from에서 뒤 모서리 to까지 눕거나 기운 그림. 둘 다 왼쪽 끝이다 */
function leaning(quads: Quads, rect: Rect, [x, y, z]: Vec, [, top, back]: Vec): void {
  const r = x + rect[2] * M;
  quads.add(
    [
      [x, y, z],
      [r, y, z],
      [r, top, back],
      [x, top, back],
    ],
    corners(rect),
  );
}

/** 자리의 왼쪽 끝에서 잰 텍셀 자리에 놓는 물건 */
type Set = (quads: Quads, x: number) => void;
const at = (x: number, y: number, z: number): Vec => [X(x), y * M, z];
const FRONT: number = CAMPER.yard.front;
const BACK: number = CAMPER.yard.back;

const chair =
  (color: 'chair' | 'red'): Set =>
  (quads, x) => {
    const [front, back] = [FRONT - 0.06, FRONT - 0.06 - 14 * M];
    upright(quads, YARD_SHEET[`${color}Back`], at(x, 0, back));
    leaning(quads, YARD_SHEET[`${color}Seat`], at(x, 13, front), at(x, 12, back));
    for (const side of [0, 19])
      leaning(quads, YARD_SHEET[`${color}Arm`], at(x + side, 20, front), at(x + side, 20, back));
    upright(quads, YARD_SHEET[`${color}Front`], at(x, 0, front));
  };
/** 윗면과 앞면이 있는 물건 */
const block =
  (top: YardPatch, side: YardPatch, z = FRONT): Set =>
  (quads, x) => {
    const [, , , deep] = YARD_SHEET[top];
    const [, , , high] = YARD_SHEET[side];
    leaning(quads, YARD_SHEET[top], at(x, high, z), at(x, high, z - deep * M));
    upright(quads, YARD_SHEET[side], at(x, 0, z));
  };
/** 상 위에 놓인 작은 것 */
const thing =
  (what: YardPatch, y: number, z: number): Set =>
  (quads, x) =>
    upright(quads, YARD_SHEET[what], at(x, y, z));
const deck: Set = (quads, x) => {
  // 앞은 낮고 머리 쪽은 높다
  // 앞에서 처졌다가 등판에서 꺾여 선다
  const [u, v, w] = YARD_SHEET.deckCloth;
  upright(quads, [u, v, w, 2], at(x, 7, FRONT));
  leaning(quads, [u, v + 2, w, 12], at(x, 9, FRONT), at(x, 8, FRONT - 0.36));
  leaning(quads, [u, v + 14, w, 26], at(x, 8, FRONT - 0.36), at(x, 29, BACK));
  upright(quads, YARD_SHEET.deckLegs, at(x, -3, FRONT - 0.1));
};
const crate = block('boxTop', 'boxFront', FRONT - 0.08);
const table = block('tableTop', 'tableFront', FRONT - 0.04);
const stool = block('stoolTop', 'stoolFront');

/** 마당 한 자리에 내놓는 것. 차례는 `Exterior.yard`의 번호이고, 폭은 `CAMPER.yard.w`를 넘지 않는다 */
export const SETS: readonly (readonly (readonly [Set, x: number, w: number])[])[] = [
  [],
  // 접는 의자 둘과 라디오
  [
    [chair('chair'), 0, 22],
    [chair('red'), 34, 22],
    [thing('mug', 0, FRONT - 0.1), 25, 6],
  ],
  // 접는 의자와 궤짝 위의 라디오
  [
    [chair('red'), 4, 22],
    [crate, 32, 18],
    [thing('radio', 15, FRONT - 0.25), 33, 16],
  ],
  // 담요를 걸친 긴 걸상
  [
    [block('benchTop', 'benchFront', FRONT - 0.06), 3, 50],
    [thing('mug', 15, FRONT - 0.2), 12, 6],
  ],
  // 눕는 의자
  [
    [deck, 4, 24],
    [crate, 34, 18],
    [thing('mug', 15, FRONT - 0.25), 40, 6],
  ],
  // 상과 걸상 둘
  [
    [table, 13, 30],
    [stool, 0, 14],
    [stool, 42, 14],
    [thing('kettle', 20, FRONT - 0.25), 17, 13],
    [thing('mug', 20, FRONT - 0.2), 33, 6],
  ],
];

/** 나눔 상자: 앞판, 속, 젖힌 뚜껑. full이면 든 것이 보인다 */
function shareBox(quads: Quads, full: boolean): void {
  const { x, back, front } = CAMPER.box;
  const [, , , high] = YARD_SHEET.shareFront;
  upright(quads, YARD_SHEET.shareLid, at(x, high, back));
  leaning(quads, YARD_SHEET.shareTop, at(x, high, front), at(x, high, back));
  if (full) upright(quads, YARD_SHEET.shareGifts, at(x + 1, high - 5, (back + front) / 2));
  upright(quads, YARD_SHEET.shareFront, at(x, 0, front));
}

/** box가 없으면 나눔 상자가 없는 차다. 값은 든 것이 있는지 */
export function yard(picks: Exterior['yard'], box?: boolean): BufferGeometry {
  const quads = new Quads();
  if (box !== undefined) shareBox(quads, box);
  picks.forEach((pick, i) => {
    for (const [set, x] of SETS[pick] ?? []) set(quads, (CAMPER.yard.at[i] ?? 0) + x);
  });
  return quads.build();
}

/** 물건마다 바닥에 드리우는 그늘. 가운데는 넓게, 발치는 겹쳐서 짙게 */
export function shades(picks: Exterior['yard'], box?: boolean): BufferGeometry {
  const quads = new Quads();
  const none = [0, 0] as const;
  const flat = (left: number, right: number, back: number, front: number): void =>
    quads.add(
      [
        [X(left), 0.008, front],
        [X(right), 0.008, front],
        [X(right), 0.008, back],
        [X(left), 0.008, back],
      ],
      [none, none, none, none],
    );
  if (box !== undefined) {
    const { x, w, back, front } = CAMPER.box;
    flat(x - 1, x + w + 1, back, front + 0.04);
    flat(x + 1, x + w - 1, back, front + 0.08);
  }
  picks.forEach((pick, i) => {
    for (const [, x, w] of SETS[pick] ?? []) {
      const left = (CAMPER.yard.at[i] ?? 0) + x;
      flat(left + 1, left + w - 1, BACK + 0.08, FRONT + 0.02);
      if (w < 14) continue;
      for (const foot of [left + 2, left + w - 2]) flat(foot - 3, foot + 3, FRONT - 0.16, FRONT + 0.07);
    }
  });
  return quads.build();
}

/** 전구 한 줄. 매다는 것들과 그 사이, 텍셀 */
interface Strand {
  readonly hang: readonly YardPatch[];
  readonly gap: number;
  /** 둘레를 물들이는 빛. 차폭등 자리의 등이 대신 낸다 */
  readonly color: number;
}
/** 차례는 `Exterior.lights`의 번호 */
export const STRANDS: readonly (Strand | undefined)[] = [
  undefined,
  { hang: ['bulbWarm'], gap: 13, color: 0xffb35c },
  { hang: ['bulbRose', 'bulbWarm', 'bulbSky'], gap: 13, color: 0xffa890 },
  { hang: ['lampRed', 'lampCream', 'lampTeal'], gap: 24, color: 0xff9c58 },
  { hang: ['star'], gap: 7, color: 0xffd08a },
];

/** 끝에서 끝까지 매달아 처지게 한 줄. 자리는 텍셀, z는 미터 */
type Span = readonly [from: Vec, to: Vec, sag: number];
/** 어닝을 폈으면 뒤끝에서 기둥을 지나 앞머리까지, 접었으면 지붕 가를 따라 건다 */
const spans = (open: boolean): readonly Span[] => {
  const { x, y, w } = CAMPER.awning;
  const edge = y - 5;
  if (open)
    return [
      [[8, 100, 0.1], [x - 1, 98, 0.1], 13],
      // 천과 단이 만나는 솔기를 따라 건다. 밑단과 얽히지 않고 창도 덜 가린다
      [[x + 1, edge, 1.29], [x + w - 1, edge, 1.29], 4],
      [[x + w + 1, 98, 0.1], [258, 98, 0.1], 11],
    ];
  return [8, 69, 130, 191].map((left): Span => [[left, 101, 0.31], [left + 61, 101, 0.31], 9]);
};

/** 매달린 등 하나. 가운데의 텍셀 자리 */
export interface Hung {
  readonly x: number;
  readonly y: number;
  /** 벽에서 나온 거리, m */
  readonly z: number;
  readonly what: YardPatch;
}
/** 매단 등이 벽에 번지는 색과 닿는 거리(텍셀) */
const WASH: Partial<Record<YardPatch, readonly [r: number, g: number, b: number, reach: number]>> = {
  bulbWarm: [255, 170, 80, 15],
  bulbRose: [255, 80, 140, 15],
  bulbSky: [90, 170, 255, 15],
  star: [255, 190, 100, 9],
  lampRed: [255, 80, 60, 24],
  lampCream: [255, 180, 90, 24],
  lampTeal: [50, 225, 205, 24],
};
/** 등불이 옆면에 번진 빛. 알베도에 그리지 않고 따로 더한다. 겹친 곳은 밝은 쪽을 쓴다 */
export function washed(hung: readonly Hung[], width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  for (const { x, y, what } of hung) {
    const [r, g, b, reach] = WASH[what] ?? [0, 0, 0, 0];
    for (let v = Math.max(0, Math.ceil(y - reach)); v < Math.min(height, y + reach); v++)
      for (let u = Math.max(0, Math.ceil(x - reach)); u < Math.min(width, x + reach); u++) {
        const f = Math.max(0, 1 - Math.hypot(u + 0.5 - x, v + 0.5 - y) / reach) ** 1.3;
        const at = ((height - 1 - v) * width + u) * 4;
        [r, g, b].forEach((c, i) => {
          out[at + i] = Math.max(out[at + i] ?? 0, c * f);
        });
      }
  }
  return out;
}

/** 큰 등은 문의 둥근 창을 가리지 않게 이 밖으로 비킨다, 텍셀 */
const PORTHOLE = [151, 181] as const;

/** 줄과 등의 도형. hung에는 매단 등의 자리를 적는다 */
export function strand(lights: number, open: boolean, hung: Hung[] = []): BufferGeometry {
  const quads = new Quads();
  const kind = STRANDS[lights];
  if (!kind) return quads.build();
  // 비스듬히 볼 때 이웃 그림이 섞여 끊기지 않게 한 점만 읽는다
  const ink = [(YARD_SHEET.wire[0] + 4) * M, (YARD_SHEET.wire[1] + 4) * M] as const;
  for (const [from, to, sag] of spans(open)) {
    const wide = to[0] - from[0];
    const spot = (along: number): Vec => {
      const f = along / wide;
      const y = from[1] + (to[1] - from[1]) * f - (1 - (f * 2 - 1) ** 2) * sag;
      return [from[0] + along, Math.round(y), from[2] + (to[2] - from[2]) * f];
    };
    for (let i = 0; i < wide; i++) {
      const [[x, y, z], [, next, far]] = [spot(i), spot(Math.min(i + 1, wide))];
      // 높이가 바뀌는 칸은 이웃에 닿게 늘이고, 깊이도 잇는다. 비스듬히 봐도 끊기지 않는다
      const low = Math.min(y, next);
      const [l, r, b, t] = [X(x), X(x) + M, low * M, (low + Math.min(7, Math.abs(y - next) + 1)) * M];
      quads.add(
        [
          [l, b, z],
          [r, b, far],
          [r, t, far],
          [l, t, z],
        ],
        [ink, ink, ink, ink],
      );
    }
    const count = Math.max(1, Math.floor((wide - 6) / kind.gap));
    for (let i = 0; i < count; i++) {
      const what = kind.hang[hung.length % kind.hang.length];
      if (!what) continue;
      const rect = YARD_SHEET[what];
      let along = (wide * (i + 0.5)) / count;
      const [l, r] = PORTHOLE.map((edge) => edge - from[0]) as [number, number];
      if (rect[2] > 8 && along > l && along < r) along = along - l < r - along ? l : r;
      const [x, y, z] = spot(along);
      hung.push({ x, y: y - rect[3] / 2 + 1, z, what });
      upright(quads, rect, [X(Math.round(x - rect[2] / 2)), (y - rect[3] + 2) * M, z + 0.01]);
    }
  }
  return quads.build();
}
