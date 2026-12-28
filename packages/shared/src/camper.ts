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
  load: {
    crate: 28,
    bundle: 40,
    tire: 24,
    can: 16,
    plant: 28,
    trunk: 24,
    cooler: 26,
    dish: 16,
    solar: 40,
    bike: 40,
    drum: 36,
    mats: 28,
  },
  loadHeight: 32,
  /** 마당에 내놓는 자리의 왼쪽 끝과 폭, 그리고 깊이(m). 차례는 `Exterior.yard` */
  yard: { at: [18, 90], w: 56, back: 0.3, front: 0.86 },
  /** 앞바퀴 앞의 나눔 상자. 어닝 기둥과 기대는 자리를 비킨다 */
  box: { x: 212, w: 26, back: 0.3, front: 0.72 },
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

type Patch = readonly [u: number, v: number, w: number, h: number];
/** 야외 가구와 전구 그림에서 조각마다의 자리. 아래에서 잰다 */
export const YARD_SHEET = {
  chairBack: [0, 0, 22, 30],
  chairFront: [22, 0, 22, 20],
  chairSeat: [44, 0, 22, 14],
  chairArm: [44, 14, 3, 14],
  redBack: [0, 32, 22, 30],
  redFront: [22, 32, 22, 20],
  redSeat: [44, 32, 22, 14],
  redArm: [44, 46, 3, 14],
  deckCloth: [66, 0, 24, 40],
  deckLegs: [66, 42, 24, 14],
  tableTop: [90, 0, 30, 14],
  tableFront: [90, 14, 30, 20],
  benchFront: [120, 0, 50, 15],
  benchTop: [120, 15, 50, 12],
  stoolFront: [170, 0, 14, 14],
  stoolTop: [170, 14, 14, 10],
  kettle: [186, 0, 13, 11],
  mug: [200, 0, 6, 6],
  radio: [186, 12, 16, 12],
  boxFront: [208, 0, 18, 15],
  boxTop: [208, 15, 18, 13],
  shareFront: [178, 26, 26, 14],
  shareLid: [178, 42, 26, 13],
  shareTop: [208, 30, 26, 13],
  shareGifts: [208, 45, 24, 11],
  wire: [240, 0, 8, 8],
  bulbWarm: [90, 40, 6, 9],
  bulbRose: [98, 40, 6, 9],
  bulbSky: [106, 40, 6, 9],
  star: [122, 40, 4, 5],
  lampRed: [130, 40, 12, 15],
  lampCream: [144, 40, 12, 15],
  lampTeal: [158, 40, 12, 15],
} as const satisfies Record<string, Patch>;
export type YardPatch = keyof typeof YARD_SHEET;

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
