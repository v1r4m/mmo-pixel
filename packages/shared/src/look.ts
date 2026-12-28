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
