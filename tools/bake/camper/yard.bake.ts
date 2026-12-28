/** 마당에 내놓는 의자와 상, 그리고 전구. 앞면과 윗면을 따로 그려 화면에서 맞춘다 */
import type { YardPatch } from '@caravan/shared';
import { YARD_SHEET } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { COATS, RAMPS as R } from '../ramps.ts';

const [W, H] = [256, 64];
const f = createField(W, H, 71);
/** x는 왼쪽, y는 아래에서 잰다 */
type Draw = (x: number, y: number) => Texel | null;

const tube = (step = 5): Texel => ({ ramp: R.steel, step, height: 3, rough: 0.35 });
const wood = (x: number, y: number, step = 4): Texel => ({
  ramp: R.wood,
  step: step + (f.hash(x >> 3, y, 3) > 0.7 ? 1 : 0),
  rough: 0.85,
});
const cloth = (ramp: Ramp, step: number, height = 0): Texel => ({ ramp, step, height, rough: 0.9 });

/** 접는 캠핑 의자. 앞으로 벌어진 다리와 팔걸이, 가운데가 처진 천 */
const chair = (ramp: Ramp) => ({
  back: ((x, y) => {
    if (y < 14) return x === 3 || x === 18 ? tube(3) : null;
    if (x < 2 || x > 19) return null;
    if (x === 2 || x === 19) return tube(6);
    const top = 28 - (Math.abs(x - 10.5) < 5 ? 1 : 0);
    if (y > top) return null;
    if (y >= top - 1) return cloth(ramp, 6, 2);
    if (y === 20 && x > 4 && x < 17) return cloth(ramp, 2, -3);
    return cloth(ramp, (x < 5 || x > 16 ? 4 : 5) - (y < 17 ? 1 : 0));
  }) satisfies Draw,
  front: ((x, y) => {
    // 팔걸이를 받치는 기둥
    if (x === 1 || x === 20) return tube(y === 19 ? 7 : 5);
    if (y >= 11 && y <= 13) return x > 1 && x < 20 ? cloth(ramp, y === 13 ? 6 : 3, y === 13 ? 2 : 0) : null;
    // 엇갈린 다리
    const cross = Math.abs(Math.abs(x - 10.5) - Math.abs(y - 5.5) * 1.45) < 0.8;
    return y < 11 && cross ? tube(4) : null;
  }) satisfies Draw,
  seat: ((x, y) =>
    cloth(
      ramp,
      Math.abs(x - 10.5) < 6 && y > 2 && y < 12 ? 4 : 5,
      -Math.round(3 - Math.abs(x - 10.5) / 4),
    )) satisfies Draw,
  arm: ((_, y) => (y < 1 ? cloth(R.frame, 5) : cloth(R.frame, 3))) satisfies Draw,
});
const [green, red] = [chair(R.leaf), chair(R.tarpRed)];

/** 세로로 길쭉한 전구. 위 두 줄은 꼭지쇠 */
const bulb =
  (ramp: Ramp): Draw =>
  (x, y) => {
    if (y >= 7) return x > 1 && x < 4 ? { ramp: R.frame, step: 3, rough: 0.6 } : null;
    const edge = (x === 0 || x === 5) && (y < 2 || y > 5);
    if (edge || (y === 0 && (x < 2 || x > 3))) return null;
    return { ramp, step: x > 0 && x < 5 && y > 0 && y < 6 ? 8 : 6, rough: 0.3, glow: 1 };
  };
/** 살이 보이는 종이등 */
const lantern =
  (ramp: Ramp): Draw =>
  (x, y) => {
    if (y >= 13 || y < 2)
      return x > 3 && x < 8 && y !== 14
        ? { ramp: R.frame, step: 2, rough: 0.8 }
        : x > 4 && x < 7
          ? { ramp: R.frame, step: 2, rough: 0.8 }
          : null;
    const half = [3.5, 4.8, 5.6, 6, 6, 6, 6, 6, 5.6, 4.8, 3.5][y - 2] ?? 0;
    const away = Math.abs(x - 5.5);
    if (away > half) return null;
    const rib = (y - 2) % 3 === 2;
    // 속의 불꽃이 비쳐 가운데가 밝다
    const step = 8 - Math.hypot(away, (y - 7) * 0.9) * 0.5 - (rib ? 1 : 0);
    return { ramp, step, rough: 0.9, glow: rib ? 0.8 : 1 };
  };

/** 뚜껑의 글자 '나눔'. 위에서 아래로 */
const SIGN = [
  '     #    #      ',
  '#    #    #      ',
  '#    #    ###### ',
  '#    ##  ########',
  '#    #      #    ',
  '#### #    ###### ',
  '     #    #    # ',
  '     #    ###### ',
];

const DRAWS: Readonly<Record<YardPatch, Draw>> = {
  chairBack: green.back,
  chairFront: green.front,
  chairSeat: green.seat,
  chairArm: green.arm,
  redBack: red.back,
  redFront: red.front,
  redSeat: red.seat,
  redArm: red.arm,
  // 줄무늬 천을 길게 늘인 눕는 의자
  deckCloth(x, y) {
    if (x < 2 || x > 21) return wood(y, x, 5);
    if (y < 1 || y > 38) return wood(x, y, 6);
    const band = Math.floor((x - 2) / 4) % 2;
    // 머리 받침
    if (y > 30 && y < 37 && x > 4 && x < 19) return cloth(R.tarpCream, y === 31 ? 4 : 6, 3);
    return cloth(band ? R.tarpCream : COATS.navy, 5 - (y > 12 && y < 20 ? 1 : 0), -1);
  },
  deckLegs: (x, y) => ((x > 1 && x < 4) || (x > 19 && x < 22) || (y > 3 && y < 6) ? wood(x, y, 3) : null),
  tableTop(x, y) {
    if (y % 5 === 4 && x > 0 && x < 29) return { ramp: R.wood, step: 1, height: -4, rough: 1 };
    return wood(x, y, 5);
  },
  tableFront(x, y) {
    if (y > 16) return wood(x, y, y === 19 ? 6 : 4);
    const left = Math.abs(x - 6 - (16 - y) * 0.9) < 1.1;
    const right = Math.abs(x - 23 + (16 - y) * 0.9) < 1.1;
    return left || right ? wood(x, y, 3) : null;
  },
  // 무릎 담요를 걸쳐 둔 긴 걸상
  benchFront(x, y) {
    if (x > 32 && x < 45 && y > 3) return cloth(COATS.plum, y === 4 ? 3 : (x - 33) % 6 === 2 ? 7 : 5, 2);
    if (y > 10) return wood(x, y, y === 14 ? 6 : 4);
    if ((x > 3 && x < 8) || (x > 41 && x < 46)) return wood(x, y, 3);
    return y > 3 && y < 6 && x > 7 && x < 42 ? wood(x, y, 2) : null;
  },
  benchTop(x, y) {
    if (x > 32 && x < 45) return cloth(COATS.plum, (x - 33) % 6 === 2 || y === 6 ? 7 : 5, 2);
    return y === 5 ? { ramp: R.wood, step: 1, height: -4, rough: 1 } : wood(x, y, 5);
  },
  stoolFront(x, y) {
    if (y > 9) return cloth(COATS.mustard, y === 13 ? 6 : 4);
    return x === 2 || x === 11 || (y === 4 && x > 2 && x < 11) ? tube(4) : null;
  },
  stoolTop: (x, y) =>
    (x < 1 || x > 12) && (y < 2 || y > 7) ? null : cloth(COATS.mustard, x === 6 && y === 5 ? 3 : 6),
  kettle(x, y) {
    if (y > 7)
      return y === 10
        ? x > 3 && x < 8
          ? tube(5)
          : null
        : x === 3 || x === 8
          ? tube(5)
          : y === 8 && x === 5
            ? tube(6)
            : null;
    if (x > 9) return y > 3 && x - 9 < y - 2 && x - 9 > y - 5 ? tube(5) : null;
    if ((x < 1 || x > 9) && (y < 1 || y > 5)) return null;
    return x < 11 && x >= 0 && x <= 9
      ? { ramp: R.tarpRed, step: y > 5 ? 6 : x < 2 ? 3 : 5, rough: 0.3 }
      : null;
  },
  mug: (x, y) =>
    x < 4
      ? { ramp: R.tile, step: y === 5 ? 7 : 6, rough: 0.4 }
      : (y === 1 || y === 4) === (x === 4) || (x === 5 && y > 1 && y < 4)
        ? y > 0 && y < 5
          ? { ramp: R.tile, step: 5, rough: 0.4 }
          : null
        : null,
  radio(x, y) {
    if (y > 9) return x === 13 ? tube(6) : null;
    if (x > 1 && x < 8 && y > 1 && y < 8)
      return { ramp: R.frame, step: (x + y) % 2 ? 2 : 4, height: -2, rough: 0.9 };
    if (x > 9 && x < 14 && y > 5 && y < 8) return { ramp: R.lit, step: 6, rough: 0.4, glow: 0.7 };
    if (y === 3 && (x === 10 || x === 13)) return tube(7);
    return { ramp: COATS.teal, step: y === 9 ? 6 : y === 0 ? 3 : 5, rough: 0.5 };
  },
  boxFront(x, y) {
    const post = x < 2 || x > 15;
    if (y % 5 === 4 && !post) return { ramp: R.wood, step: 0, height: -4, rough: 1 };
    return wood(x, Math.floor(y / 5), post ? 5 : 4);
  },
  boxTop: (x, y) =>
    x % 6 === 5 ? { ramp: R.wood, step: 1, height: -4, rough: 1 } : wood(y, Math.floor(x / 6), 5),
  // 뚜껑을 젖혀 둔 궤짝. 뚜껑 안쪽에 글자를 칠했다
  shareLid(x, y) {
    if (x < 1 || x > 24 || y > 11) return wood(y, x, y === 12 ? 6 : 5);
    if (SIGN[10 - y]?.[x - 5] === '#') return { ramp: R.tarpCream, step: 8, height: 1, rough: 0.8 };
    return { ramp: COATS.teal, step: y < 2 ? 3 : 4, rough: 0.8 };
  },
  shareFront(x, y) {
    const post = x < 3 || x > 22;
    if (post) return { ramp: COATS.teal, step: x === 0 || x === 23 ? 7 : 5, height: 2, rough: 0.7 };
    if (y > 11) return { ramp: COATS.teal, step: 7, height: 2, rough: 0.7 };
    if (y % 4 === 3) return { ramp: R.wood, step: 0, height: -4, rough: 1 };
    return wood(x, Math.floor(y / 4), y % 4 === 2 ? 6 : 5);
  },
  // 위에서 들여다본 속. 깔아 둔 천이 보인다
  shareTop(x, y) {
    if (x < 2 || x > 23 || y < 1) return { ramp: COATS.teal, step: 6, height: 2, rough: 0.7 };
    return cloth(R.wood, y > 9 || x < 4 || x > 21 ? 0 : 1, -4);
  },
  // 든 것이 있으면 위로 고개를 내민다: 묶은 보자기, 병, 책
  shareGifts(x, y) {
    if (x < 12) {
      const away = Math.abs(x - 5.5);
      if (y > 7) return away > 0.6 && away < 3.2 && y - 7 < away + 1 ? cloth(COATS.mustard, 6) : null;
      if (away > ([5.5, 5.5, 5.5, 5.2, 4.8, 4, 2.6, 1.4][y] ?? 0)) return null;
      return cloth(COATS.mustard, y === 7 ? 3 : x < 3 ? 6 : x > 8 ? 4 : 5, 2);
    }
    if (x < 17) {
      if (y > 9 || (y > 6 && (x < 14 || x > 15)) || x === 12) return null;
      return { ramp: y > 8 ? R.tarpRed : COATS.sky, step: x === 13 ? 7 : 5, rough: 0.25 };
    }
    if (x > 18 && x < 21) return y < 9 ? cloth(R.tarpRed, y === 6 || y === 2 ? 7 : 4) : null;
    return x > 20 && y < 7 ? cloth(COATS.plum, y === 5 || x === 21 ? 6 : 4) : null;
  },
  wire: () => ({ ramp: R.frame, step: 1, rough: 0.9 }),
  bulbWarm: bulb(R.lit),
  bulbRose: bulb(R.rose),
  bulbSky: bulb(COATS.sky),
  star: (x, y) =>
    y === 4
      ? x === 1 || x === 2
        ? { ramp: R.frame, step: 2, rough: 0.8 }
        : null
      : (x === 0 || x === 3) && (y === 0 || y === 3)
        ? null
        : { ramp: R.lit, step: 8, rough: 0.3, glow: 1 },
  lampRed: lantern(R.tarpRed),
  lampCream: lantern(R.lit),
  lampTeal: lantern(COATS.teal),
};

const PATCHES = Object.entries(YARD_SHEET) as [YardPatch, readonly [number, number, number, number]][];

export default [
  defineAsset({
    id: 'camper/yard',
    size: [W, H],
    paint: (pb, rough) =>
      paintTile(pb, rough, (u, v) => {
        const up = H - 1 - v;
        const hit = PATCHES.find(([, [x, y, w, h]]) => u >= x && u < x + w && up >= y && up < y + h);
        return hit ? DRAWS[hit[0]](u - hit[1][0], up - hit[1][1]) : null;
      }),
  }),
];
