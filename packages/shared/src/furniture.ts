/** 캠핑카의 실내와 가구의 치수. 단위는 텍셀. 굽기, 화면, 뒤의 배치와 충돌이 함께 쓴다 */

/** 배치하는 방. 한 칸은 8텍셀(0.25m)이고 28 × 12칸이다. x는 `CAMPER`의 옆면 자리, back은 옆면에서 뒷벽까지 */
export const ROOM = { x: 10, floor: 17, back: 98, cell: 8, columns: 28, rows: 12 } as const;

/** 뒷벽의 창. 뚫려 있어 바깥 풍경이 그대로 보인다 */
export const BACK_WINDOWS = {
  bed: { x: 26, y: 58, w: 46, h: 24 },
  kitchen: { x: 110, y: 60, w: 42, h: 18 },
  sofa: { x: 184, y: 54, w: 36, h: 24 },
  cab: { x: 230, y: 50, w: 15, h: 16 },
} as const;

/** 상자 하나. at은 차지한 자리의 왼쪽, 바닥, 뒤에서 잰다. d가 0이면 세워 둔 그림 한 장이다 */
export interface Part {
  readonly at: readonly [x: number, y: number, z: number];
  readonly size: readonly [w: number, h: number, d: number];
  /** 뒷면의 그림이 따로 있다. 없으면 돌려 세웠을 때 앞면의 그림을 뒤에도 쓴다 */
  readonly back?: true;
  /** 다리처럼 속이 비어 건너편이 보인다 */
  readonly open?: true;
}

export interface Furniture {
  /** 놓는 곳: 바닥, 뒷벽, 다른 가구의 위 */
  readonly on: 'floor' | 'wall' | 'top';
  /** 바닥에서 차지하는 칸. 벽에 거는 것은 폭과 높이다 */
  readonly cells: readonly [w: number, d: number];
  /** 위에 물건을 올릴 수 있으면 그 높이 */
  readonly top?: number;
  /** 어느 쪽에서 보아도 같다. 돌려도 그림이 그대로다 */
  readonly round?: true;
  readonly parts: Readonly<Record<string, Part>>;
}

/** 모양이 저마다 다른 가구 */
const SHAPES = {
  bed: {
    on: 'floor',
    cells: [9, 5],
    parts: {
      head: { at: [0, 0, 0], size: [4, 30, 40] },
      frame: { at: [4, 0, 0], size: [68, 11, 39], back: true },
      quilt: { at: [4, 11, 0], size: [67, 8, 40] },
      cat: { at: [46, 18, 22], size: [20, 12, 0] },
    },
  },
  shelf: {
    on: 'floor',
    cells: [3, 2],
    top: 58,
    parts: {
      case: { at: [0, 0, 0], size: [24, 58, 14], back: true },
    },
  },
  stove: {
    on: 'floor',
    cells: [7, 3],
    parts: {
      base: { at: [0, 0, 0], size: [56, 26, 22], back: true },
      worktop: { at: [0, 26, 0], size: [56, 3, 24] },
      kettle: { at: [5, 29, 13], size: [16, 14, 0] },
      jars: { at: [36, 29, 6], size: [18, 14, 0] },
    },
  },
  fridge: {
    on: 'floor',
    cells: [3, 3],
    top: 50,
    parts: {
      body: { at: [1, 0, 0], size: [22, 50, 22], back: true },
    },
  },
  lamp: {
    on: 'floor',
    cells: [1, 1],
    round: true,
    parts: {
      base: { at: [0, 0, 1], size: [8, 2, 6] },
      pole: { at: [3, 2, 3], size: [2, 36, 2] },
      shade: { at: [0, 36, 1], size: [8, 10, 6] },
    },
  },
  sofa: {
    on: 'floor',
    cells: [5, 3],
    parts: {
      rest: { at: [4, 0, 0], size: [32, 29, 8], back: true },
      seat: { at: [4, 0, 8], size: [32, 13, 15] },
      left: { at: [0, 0, 0], size: [5, 19, 24] },
      right: { at: [35, 0, 0], size: [5, 19, 24] },
      cushion: { at: [22, 13, 11], size: [13, 12, 0] },
    },
  },
  table: {
    on: 'floor',
    cells: [4, 2],
    top: 15,
    parts: {
      legs: { at: [2, 0, 2], size: [28, 13, 12], open: true },
      board: { at: [0, 13, 0], size: [32, 2, 16] },
    },
  },
  chest: {
    on: 'floor',
    cells: [3, 2],
    top: 13,
    parts: {
      box: { at: [0, 0, 1], size: [24, 13, 14], back: true },
    },
  },
  desk: {
    on: 'floor',
    cells: [6, 3],
    top: 25,
    parts: {
      drawers: { at: [1, 0, 1], size: [15, 23, 21], back: true },
      trestle: { at: [40, 0, 2], size: [6, 23, 19], open: true },
      board: { at: [0, 23, 0], size: [48, 2, 24] },
    },
  },
  armchair: {
    on: 'floor',
    cells: [4, 3],
    parts: {
      rest: { at: [2, 0, 0], size: [28, 29, 8], back: true },
      seat: { at: [5, 0, 8], size: [22, 13, 14] },
      left: { at: [0, 0, 1], size: [5, 18, 22] },
      right: { at: [27, 0, 1], size: [5, 18, 22] },
    },
  },
  cabinet: {
    on: 'floor',
    cells: [4, 2],
    top: 27,
    parts: {
      feet: { at: [1, 0, 1], size: [30, 3, 12], open: true },
      body: { at: [0, 3, 0], size: [32, 24, 14], back: true },
    },
  },
  stool: {
    on: 'floor',
    cells: [2, 2],
    round: true,
    parts: {
      legs: { at: [2, 0, 3], size: [12, 13, 9], open: true },
      seat: { at: [1, 13, 2], size: [14, 3, 12] },
    },
  },
  plant: {
    on: 'floor',
    cells: [2, 2],
    round: true,
    parts: {
      pot: { at: [3, 0, 3], size: [10, 10, 9] },
      leaves: { at: [0, 9, 8], size: [16, 32, 0] },
    },
  },
  heater: {
    on: 'floor',
    cells: [2, 2],
    parts: {
      tank: { at: [1, 0, 2], size: [14, 5, 12] },
      stove: { at: [2, 5, 3], size: [12, 15, 10], back: true },
      lid: { at: [1, 20, 2], size: [14, 2, 12] },
    },
  },
  arcade: {
    on: 'floor',
    cells: [3, 3],
    parts: {
      base: { at: [1, 0, 0], size: [22, 21, 19], back: true },
      deck: { at: [0, 21, 0], size: [24, 3, 23] },
      screen: { at: [1, 24, 0], size: [22, 27, 13], back: true },
    },
  },
  washer: {
    on: 'floor',
    cells: [3, 3],
    top: 29,
    parts: {
      body: { at: [1, 0, 0], size: [22, 29, 21], back: true },
    },
  },
  globe: {
    on: 'top',
    cells: [2, 1],
    parts: {
      ball: { at: [0, 0, 0], size: [16, 14, 0] },
    },
  },
  radio: {
    on: 'top',
    cells: [2, 1],
    parts: {
      box: { at: [0, 0, 1], size: [15, 9, 6], back: true },
      aerial: { at: [13, 9, 2], size: [1, 5, 0] },
    },
  },
  tea: {
    on: 'top',
    cells: [3, 1],
    parts: {
      mug: { at: [1, 0, 4], size: [6, 5, 0] },
      bowl: { at: [8, 0, 4], size: [12, 6, 0] },
    },
  },
  tv: {
    on: 'top',
    cells: [2, 2],
    parts: {
      box: { at: [0, 0, 1], size: [16, 13, 12], back: true },
      aerial: { at: [3, 13, 6], size: [11, 6, 0] },
    },
  },
  cactus: {
    on: 'top',
    cells: [1, 1],
    parts: {
      pot: { at: [0, 0, 4], size: [8, 14, 0] },
    },
  },
  books: {
    on: 'top',
    cells: [2, 1],
    parts: {
      pile: { at: [1, 0, 1], size: [14, 7, 7], back: true },
    },
  },
  poster: {
    on: 'wall',
    cells: [2, 3],
    parts: {
      paper: { at: [0, 0, 1], size: [16, 23, 0] },
    },
  },
  clock: {
    on: 'wall',
    cells: [2, 2],
    parts: {
      dial: { at: [0, 0, 1], size: [15, 15, 0] },
    },
  },
  guitar: {
    on: 'wall',
    cells: [2, 5],
    parts: {
      body: { at: [1, 0, 1], size: [14, 39, 0] },
    },
  },
  cards: {
    on: 'wall',
    cells: [4, 2],
    parts: {
      three: { at: [4, 1, 1], size: [27, 11, 0] },
    },
  },
  screen: {
    on: 'floor',
    cells: [5, 1],
    parts: {
      panels: { at: [0, 0, 3], size: [40, 46, 2], back: true },
    },
  },
  bench: {
    on: 'floor',
    cells: [5, 2],
    parts: {
      legs: { at: [1, 0, 2], size: [38, 9, 12], open: true },
      seat: { at: [0, 9, 1], size: [40, 4, 14] },
    },
  },
  suitcases: {
    on: 'floor',
    cells: [3, 2],
    top: 23,
    parts: {
      lower: { at: [0, 0, 0], size: [24, 12, 15], back: true },
      upper: { at: [0, 12, 1], size: [23, 11, 14], back: true },
    },
  },
  lantern: {
    on: 'top',
    cells: [1, 1],
    parts: {
      body: { at: [0, 0, 4], size: [8, 15, 0] },
    },
  },
  aquarium: {
    on: 'top',
    cells: [2, 1],
    parts: {
      tank: { at: [0, 0, 0], size: [16, 12, 7], back: true },
    },
  },
  record: {
    on: 'top',
    cells: [3, 2],
    parts: {
      box: { at: [2, 0, 2], size: [20, 5, 13], back: true },
      lid: { at: [2, 5, 1], size: [20, 11, 1], back: true },
    },
  },
  neon: {
    on: 'wall',
    cells: [3, 2],
    parts: {
      sign: { at: [0, 0, 1], size: [24, 15, 0] },
    },
  },
  pennant: {
    on: 'wall',
    cells: [4, 1],
    parts: {
      line: { at: [0, 0, 1], size: [32, 8, 0] },
    },
  },
} as const satisfies Record<string, Furniture>;

/** 색만 다른 가구와 그 바탕. 치수와 규칙은 같다 */
export const VARIANTS = {
  sofaPlum: 'sofa',
  bedFaded: 'bed',
  fridgeGreen: 'fridge',
  armchairCream: 'armchair',
  lampBlue: 'lamp',
  cabinetMint: 'cabinet',
} as const satisfies Record<string, keyof typeof SHAPES>;
export type FurnitureVariant = keyof typeof VARIANTS;

/** 놓을 수 있는 가구. 열쇠는 저장소에 적히므로 바꾸지 않는다 */
export const FURNITURE = {
  ...SHAPES,
  sofaPlum: SHAPES.sofa,
  bedFaded: SHAPES.bed,
  fridgeGreen: SHAPES.fridge,
  armchairCream: SHAPES.armchair,
  lampBlue: SHAPES.lamp,
  cabinetMint: SHAPES.cabinet,
} as const satisfies Record<string, Furniture>;
export type FurnitureKind = keyof typeof FURNITURE;
/** 좁은 형 대신 `Furniture`로 읽는다 */
export const furnitureOf = (kind: FurnitureKind): Furniture => FURNITURE[kind];

/** 차에 붙어 있어 옮길 수 없는 것 */
export const FIXTURES = {
  cab: {
    on: 'floor',
    cells: [6, 12],
    parts: {
      dash: { at: [22, 0, 0], size: [14, 27, 92] },
      pedestal: { at: [2, 0, 56], size: [14, 11, 20] },
      chair: { at: [0, 11, 55], size: [5, 32, 22] },
      cushion: { at: [5, 11, 55], size: [13, 5, 22] },
      wheel: { at: [14, 18, 66], size: [12, 16, 0] },
    },
  },
  loft: {
    on: 'floor',
    cells: [3, 12],
    parts: {
      board: { at: [0, 0, 0], size: [27, 3, 54] },
      bag: { at: [1, 3, 3], size: [21, 6, 48] },
    },
  },
} as const satisfies Record<string, Furniture>;

const ALL: Readonly<Record<string, Furniture>> = { ...FURNITURE, ...FIXTURES };

export interface Seat {
  readonly kind: FurnitureKind;
  /** 왼쪽 뒤 칸. 벽에 거는 것의 row는 바닥에서 위로 센다 */
  readonly column: number;
  readonly row: number;
  /** 위에서 보아 시계 방향으로 돌린 횟수. 없으면 0이고 앞을 본다 */
  readonly turn?: Turn;
}
export type Turn = 0 | 1 | 2 | 3;
/** 어디에 어느 쪽을 보게 놓을지 */
export type Arrangement = Required<Pick<Seat, 'column' | 'row' | 'turn'>>;

/** 처음 받는 차의 배치 */
export const FIRST_HOME: readonly Seat[] = [
  { kind: 'bed', column: 0, row: 0 },
  { kind: 'shelf', column: 9, row: 0 },
  { kind: 'stove', column: 12, row: 0 },
  { kind: 'fridge', column: 19, row: 0 },
  { kind: 'lamp', column: 27, row: 1 },
  { kind: 'sofa', column: 22, row: 0 },
  { kind: 'table', column: 22, row: 5 },
  { kind: 'chest', column: 9, row: 4 },
  { kind: 'globe', column: 9, row: 1 },
  { kind: 'radio', column: 20, row: 1 },
  { kind: 'tea', column: 23, row: 6 },
  { kind: 'cards', column: 18, row: 8 },
];

export interface Placed extends Part {
  /** `bed.quilt`처럼 가구와 부분의 이름 */
  readonly id: string;
  /** 모음 그림에서 왼쪽 아래 */
  readonly sheet: readonly [x: number, y: number];
}

export const FURNITURE_SHEET_WIDTH = 256;

/** 부분마다 앞면, 그 위에 윗면, 오른쪽에 옆면, 그 오른쪽에 뒷면을 붙여 한 장에 줄지어 놓는다 */
function pack(): { parts: readonly Placed[]; height: number } {
  const parts: Placed[] = [];
  const all = Object.entries(ALL).flatMap(([kind, { parts: own }]) =>
    Object.entries(own).map(([name, part]: [string, Part]) => ({ ...part, id: `${kind}.${name}` })),
  );
  // 키가 비슷한 것끼리 놓아 빈 자리를 줄인다
  all.sort((a, b) => b.size[1] + b.size[2] - (a.size[1] + a.size[2]));
  let [x, y, row] = [0, 0, 0];
  for (const part of all) {
    const [w, h, d] = part.size;
    const wide = w + d + (part.back ? w : 0);
    if (x + wide > FURNITURE_SHEET_WIDTH) [x, y, row] = [0, y + row, 0];
    parts.push({ ...part, sheet: [x, y] });
    // 이웃한 그림이 가장자리에 스며들지 않게 한 줄씩 띄운다
    x += wide + 1;
    row = Math.max(row, h + d + 1);
  }
  return { parts, height: y + row };
}
const packed = pack();
export const FURNITURE_PARTS = packed.parts;
export const FURNITURE_SHEET_HEIGHT = Math.ceil(packed.height / 16) * 16;
