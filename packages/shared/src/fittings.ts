/** 건물에 붙는 부품의 앞면 그림. 한 장에 나란히 놓는다. 크기는 텍셀 */
export const FITTINGS = {
  'window-lit': [32, 40],
  'window-blind': [32, 40],
  'window-dark': [32, 40],
  'window-broken': [32, 40],
  'window-boarded': [32, 40],
  door: [30, 66],
  'door-red': [30, 66],
  'door-grey': [30, 66],
  ac: [28, 22],
  'ac-old': [28, 22],
  fan: [24, 24],
  vent: [22, 16],
  meter: [16, 22],
} as const satisfies Record<string, readonly [w: number, h: number]>;

export type Fitting = keyof typeof FITTINGS;

/** 이웃한 그림이 축소될 때 섞이지 않게 띄우는 텍셀 */
const GAP = 4;
export const FITTINGS_SHEET = [448, 72] as const;

/** 그림의 왼쪽 끝 텍셀. 모두 시트의 바닥에 붙는다 */
export function fittingAt(name: Fitting): number {
  let x = 0;
  for (const [key, [w]] of Object.entries(FITTINGS)) {
    if (key === name) return x;
    x += w + GAP;
  }
  throw new Error(`부품 그림이 없다: ${name}`);
}
