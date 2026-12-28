/** 차의 겉모습. 그림이 아니라 숫자다: 서버는 이것만 전하고 칠은 각 클라이언트가 한다 */
export interface Paint {
  /** 색 번호: 아랫몸, 윗몸, 띠와 문 */
  readonly colors: readonly [body: number, upper: number, band: number];
  /** 데칼 번호: 창 사이, 문 옆. 0이면 붙이지 않는다 */
  readonly decals: readonly [windows: number, door: number];
}

/** 고를 수 있는 수. 늘릴 때 뒤에만 붙인다: 저장된 번호의 뜻이 바뀌면 안 된다 */
export const PAINT_SIZES = { colors: 12, decals: 12 } as const;

/** 데칼 한 장의 크기와, 옆면에서 붙는 자리의 왼쪽 아래. 단위는 텍셀 */
export const DECAL = {
  size: 16,
  at: [
    [67, 52],
    [204, 50],
  ],
} as const;

/** 칠하기 전의 차 */
export const PLAIN: Paint = { colors: [0, 1, 2], decals: [1, 0] };

/** 처음 받는 차의 칠. 하나를 뽑아 준다 */
export const FIRST_PAINTS: readonly Paint[] = [
  PLAIN,
  { colors: [6, 7, 10], decals: [5, 0] },
  { colors: [4, 1, 9], decals: [10, 0] },
  { colors: [3, 1, 5], decals: [2, 0] },
  { colors: [5, 7, 9], decals: [0, 9] },
  { colors: [11, 1, 3], decals: [7, 0] },
  { colors: [2, 1, 0], decals: [0, 4] },
  { colors: [8, 7, 3], decals: [3, 0] },
];

const indexes = (value: unknown, count: number, size: number): boolean =>
  Array.isArray(value) &&
  value.length === count &&
  value.every((v) => Number.isInteger(v) && v >= 0 && v < size);

/** 바깥에서 온 값이 칠할 수 있는 것인지. 서버와 클라이언트가 같은 검사를 쓴다 */
export function isPaint(value: unknown): value is Paint {
  if (typeof value !== 'object' || value === null) return false;
  const { colors, decals } = value as Record<string, unknown>;
  return indexes(colors, 3, PAINT_SIZES.colors) && indexes(decals, 2, PAINT_SIZES.decals);
}

/** 전송할 때 쓰는 한 줄 */
export const paintCode = ({ colors, decals }: Paint): string => [...colors, ...decals].join('.');

/** `paintCode`를 되돌린다. 칠할 수 없는 값이면 없다 */
export function paintFrom(code: string): Paint | undefined {
  const all = code.split('.').map((part) => (part ? Number(part) : Number.NaN));
  const paint = { colors: all.slice(0, 3), decals: all.slice(3) };
  return isPaint(paint) ? paint : undefined;
}

/** RGBA 그림. 왼쪽 위에서 시작한다 */
export interface Sheet {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** 칠할 수 있는 그림 */
export interface Coatable {
  readonly base: Sheet;
  /** 칠한 자리의 지도. 빨강은 (자리 + 1) × 60, 초록은 밝기 단계 × 28 */
  readonly coat: Sheet;
}

/** 색표(한 줄이 색 하나, 어두운 쪽부터)와 데칼(가로로 늘어놓은 것) */
export interface Stock {
  readonly coats: Sheet;
  readonly decals: Sheet;
}

/** 칠한 자리의 색을 갈아 끼운 그림. 밝기 단계는 그대로라 무늬와 때가 남는다 */
export function painted(skin: Coatable, colors: Paint['colors'], { coats }: Stock) {
  const out = new Uint8ClampedArray(skin.base.data);
  const { data } = skin.coat;
  for (let i = 0; i < out.length; i += 4) {
    if (!data[i + 3]) continue;
    const color = colors[Math.round((data[i] ?? 0) / 60) - 1];
    if (color === undefined) continue;
    const from = (color * coats.width + Math.round((data[i + 1] ?? 0) / 28)) * 4;
    out.set(coats.data.subarray(from, from + 3), i);
  }
  return out;
}

/** 옆면에 데칼을 붙인다. 칠이 벗겨져 녹이 난 곳에는 붙어 있지 않다 */
export function stick(
  out: Uint8ClampedArray,
  { coat }: Pick<Coatable, 'coat'>,
  decals: Paint['decals'],
  stock: Stock,
): void {
  const S = DECAL.size;
  DECAL.at.forEach(([left, low], spot) => {
    const which = decals[spot] ?? 0;
    const top = coat.height - low - S;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const from = (y * stock.decals.width + which * S + x) * 4;
        const to = ((top + y) * coat.width + left + x) * 4;
        if (stock.decals.data[from + 3] && coat.data[to + 3])
          out.set(stock.decals.data.subarray(from, from + 3), to);
      }
  });
}
