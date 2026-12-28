/** 외형은 그림이 아니라 숫자다. 서버는 이것만 전하고 그림은 각 클라이언트가 굽는다. (docs/design/02-art-bible.md §4) */
export interface Look {
  /** 체격 */
  readonly build: number;
  /** 머리 모양 */
  readonly hair: number;
  /** 옷 한 벌 */
  readonly outfit: number;
  /** 색 번호: 피부, 머리, 윗옷, 아래옷, 포인트 */
  readonly colors: readonly [skin: number, hair: number, top: number, legs: number, accent: number];
}

/** 고를 수 있는 수. 늘릴 때 뒤에만 붙인다: 저장된 번호의 뜻이 바뀌면 안 된다 */
export const LOOK_SIZES = { build: 3, hair: 5, outfit: 6, colors: [5, 7, 8, 6, 6] } as const;

const isIndex = (value: unknown, size: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < size;

/** 바깥에서 온 값이 그릴 수 있는 외형인지. 서버와 클라이언트가 같은 검사를 쓴다 */
export function isLook(value: unknown): value is Look {
  if (typeof value !== 'object' || value === null) return false;
  const { build, hair, outfit, colors } = value as Record<string, unknown>;
  return (
    isIndex(build, LOOK_SIZES.build) &&
    isIndex(hair, LOOK_SIZES.hair) &&
    isIndex(outfit, LOOK_SIZES.outfit) &&
    Array.isArray(colors) &&
    colors.length === LOOK_SIZES.colors.length &&
    LOOK_SIZES.colors.every((size, i) => isIndex(colors[i], size))
  );
}

/** 처음 고르는 화면에 놓이는 여섯 사람 */
export const DEFAULT_LOOKS: readonly Look[] = [
  { build: 1, hair: 0, outfit: 0, colors: [0, 0, 0, 1, 2] },
  { build: 2, hair: 4, outfit: 1, colors: [3, 6, 4, 0, 4] },
  { build: 1, hair: 2, outfit: 2, colors: [4, 1, 4, 2, 0] },
  { build: 0, hair: 3, outfit: 3, colors: [1, 4, 5, 1, 3] },
  { build: 0, hair: 2, outfit: 4, colors: [2, 0, 3, 0, 1] },
  { build: 1, hair: 2, outfit: 5, colors: [0, 3, 7, 2, 4] },
];

/** 전송할 때 쓰는 한 줄. 수가 늘어도 형식이 바뀌지 않는다 */
export const lookCode = ({ build, hair, outfit, colors }: Look): string =>
  [build, hair, outfit, ...colors].join('.');

/** `lookCode`를 되돌린다. 그릴 수 없는 값이면 없다 */
export function lookFrom(code: string): Look | undefined {
  const [build, hair, outfit, ...colors] = code.split('.').map((part) => (part ? Number(part) : Number.NaN));
  const look = { build, hair, outfit, colors };
  return isLook(look) ? look : undefined;
}
