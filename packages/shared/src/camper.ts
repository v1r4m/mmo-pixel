/** 캠핑카의 생김새. 단위는 텍셀(1/32m), 원점은 땅에 닿은 뒤끝, x는 앞쪽, y는 위쪽. 굽기와 화면이 함께 쓴다 */

type Spot = readonly [x: number, y: number];
interface Area {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const CAMPER = {
  /** 옆면 그림의 크기 */
  size: [288, 112],
  /** 차체의 폭(깊이) */
  depth: 100,
  /** 옆에서 본 윤곽, 시계 방향. 앞은 침대칸이 운전석 위로 튀어나왔다 */
  profile: [
    [4, 13],
    [2, 17],
    [2, 90],
    [4, 97],
    [9, 102],
    [17, 104],
    [246, 104],
    [256, 101],
    [262, 95],
    [264, 86],
    [261, 77],
    [254, 72],
    [246, 70],
    [259, 49],
    [274, 45],
    [280, 38],
    [281, 18],
    [278, 13],
  ] as readonly Spot[],
  /** 뒤에서 여기까지는 뒷면, nose부터는 앞면이다. 그 사이가 지붕 */
  roof: [17, 246],
  wheels: [62, 240],
  wheel: { radius: 14, arch: 17 },
  door: { x: 152, y: 17, w: 28, h: 64 },
  windows: {
    bed: { x: 20, y: 50, w: 44, h: 24 },
    kitchen: { x: 88, y: 50, w: 46, h: 22 },
    bunk: { x: 216, y: 81, w: 30, h: 13 },
    cab: { x: 224, y: 50, w: 23, h: 17 },
  } satisfies Record<string, Area>,
  awning: { x: 84, y: 98, w: 120 },
  /** 지붕 짐 그림에서 물건마다 차지하는 폭 */
  load: { crate: 28, bundle: 40, tire: 24, can: 16, plant: 28, trunk: 24, cooler: 26, dish: 16 },
  loadHeight: 32,
} as const;

/** 짐 그림에서 물건의 왼쪽 끝 */
export function loadAt(item: keyof typeof CAMPER.load): number {
  let x = 0;
  for (const [name, w] of Object.entries(CAMPER.load)) {
    if (name === item) return x;
    x += w;
  }
  return x;
}

/** 윤곽 안쪽인가. 짝수-홀수 규칙 */
export function insideCamper(x: number, y: number): boolean {
  let inside = false;
  const { profile } = CAMPER;
  profile.forEach(([ax, ay], i) => {
    const [bx, by] = profile[(i + 1) % profile.length] ?? [ax, ay];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}
