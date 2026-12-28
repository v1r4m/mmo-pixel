/**
 * 물네온 거리의 원경 도시 5겹. 16텍셀 = 1m(원경판만의 예외). 가로로 이어 붙는다.
 * 1이 가장 가깝다. 안개와 하늘빛은 셰이더가 입히므로 여기서는 빛 없는 색과 켜진 창만 그린다.
 */
import type { Asset } from '../kit/asset.ts';
import { defineAsset } from '../kit/asset.ts';
import { createField } from '../kit/tile.ts';
import { RAMPS as R, REGIONS } from '../ramps.ts';

const [W, H] = [1024, 256];
const street = REGIONS['neon-shallows'];

/** 한 겹을 칠하는 판. v는 아래에서 위로 센다 */
class Sheet {
  /** 램프 단계. -1은 빈 하늘 */
  readonly step = new Int8Array(W * H).fill(-1);
  readonly light = new Int32Array(W * H);
  rect(u: number, v: number, w: number, h: number, step: number): void {
    this.#each(u, v, w, h, (i) => {
      this.step[i] = step;
      this.light[i] = 0;
    });
  }
  /** 이미 벽이 있는 곳에만 켠다 */
  glow(u: number, v: number, w: number, h: number, color: number): void {
    this.#each(u, v, w, h, (i) => {
      if ((this.step[i] ?? -1) >= 0) this.light[i] = color;
    });
  }
  #each(u: number, v: number, w: number, h: number, run: (i: number) => void): void {
    for (let y = Math.max(0, Math.round(v)); y < Math.min(H, Math.round(v + h)); y++) {
      for (let x = Math.round(u); x < Math.round(u + w); x++) run((H - 1 - y) * W + (((x % W) + W) % W));
    }
  }
}

interface Layer {
  readonly seed: number;
  /** 지붕의 높이, 텍셀 */
  readonly tops: readonly [low: number, high: number];
  readonly widths: readonly [number, number];
  /** 불 켜진 층의 비율. 도시는 거의 비었다 */
  readonly lit: number;
  /** 세로 간판의 수 */
  readonly signs: number;
  /** 창 한 칸의 간격, 텍셀 */
  readonly pitch: number;
  /** 건물 사이가 벌어질 확률. 틈으로 뒤의 겹이 보여야 깊어진다 */
  readonly gaps: number;
  readonly landmark?: (s: Sheet) => void;
}

function paintLayer({ seed, tops, widths, lit, signs, pitch, gaps, landmark }: Layer): Sheet {
  const s = new Sheet();
  const f = createField(W, H, seed);
  let salt = 0;
  /** 가까운 겹은 창틀과 지붕선이 또렷하다. 그래야 켜진 창이 허공에 뜨지 않는다 */
  const near = pitch > 3;
  const roll = (): number => f.hash(salt++, seed, 1);
  const between = ([a, b]: readonly [number, number]): number => Math.round(a + (b - a) * roll());

  const windows = (u: number, w: number, bottom: number, top: number, step: number): void => {
    const kind = roll();
    const [col, row] =
      kind < 0.45 ? [pitch, pitch + 1] : kind < 0.75 ? [pitch * 2, pitch] : [pitch, pitch * 2];
    const size = [Math.max(1, col - 2), Math.max(1, row - 2)] as const;
    const columns = Math.floor((w - 3) / col);
    const left = u + Math.round((w - columns * col) / 2);
    for (let v = top - 4 - row; v > bottom; v -= row) {
      // 한 층의 불은 이웃한 창끼리 이어진다. 흩뿌린 점은 잡티로 보인다
      // 아래층은 앞 겹에 가려 선만 남으므로 위쪽에만 켠다
      const from = roll() < lit && v > top - 44 ? Math.floor(roll() * columns) : -1;
      const to = from + 1 + Math.floor(roll() * 3);
      const color = roll() < 0.85 ? (roll() < 0.6 ? 0xd98a4a : 0xffc27a) : 0x5fa8c0;
      for (let c = 0; c < columns; c++) {
        s.rect(left + c * col + 1, v, size[0], size[1], step - (near ? 2 : 1));
        if (from >= 0 && c >= from && c < to) s.glow(left + c * col + 1, v, size[0], size[1], color);
      }
    }
  };

  const roof = (u: number, w: number, top: number, step: number): void => {
    const pick = roll();
    if (pick < 0.16 && w > 14) {
      // 한쪽으로 기운 지붕
      const rise = Math.round(w * (0.3 + roll() * 0.35));
      const flip = roll() < 0.5;
      for (let x = 0; x < w; x += 2) {
        const h = Math.round((rise * (flip ? w - x : x)) / w);
        s.rect(u + x, top, 2, h, step);
        s.rect(u + x, top + h, 2, 1, step + 1);
      }
    } else if (pick < 0.3 && w > 16) {
      // 물탱크
      const x = u + 3 + Math.floor(roll() * (w - 14));
      s.rect(x + 1, top, 1, 3, step - 1);
      s.rect(x + 6, top, 1, 3, step - 1);
      s.rect(x, top + 3, 8, 6, step);
      s.rect(x + 1, top + 9, 6, 1, step + 1);
    } else if (pick < 0.55) {
      const x = u + Math.floor(w * (0.2 + roll() * 0.5));
      const h = 8 + Math.floor(roll() * 12);
      s.rect(x, top, 1, h, step - 1);
      s.rect(x - 2, top + h - 3, 5, 1, step - 1);
      s.rect(x - 1, top + h - 6, 3, 1, step - 1);
    } else if (pick < 0.8) {
      s.rect(u + 2, top, Math.max(5, Math.round(w * 0.3)), 5, step - 1);
      s.rect(u + Math.round(w * 0.6), top, 4, 2, step);
    }
    if (roll() < 0.5) for (let x = u + 4; x < u + w - 4; x += 6) s.rect(x, top, 3, 2, step - 1);
  };

  const block = (u: number, w: number, bottom: number, top: number, step: number): void => {
    s.rect(u, bottom, w, top - bottom, step);
    // 꺾인 옆면은 한 단계 어둡다
    const side = Math.max(2, Math.round(w * 0.2));
    s.rect(u + w - side, bottom, side, top - bottom, step - 1);
    windows(u, w - side, bottom, top, step);
    s.rect(u - 1, top - 1, w + 2, 2, step + (near ? 2 : 1));
  };

  for (let u = 0; u < W - 8; ) {
    const w = Math.min(between(widths), W - u);
    // 높이는 천천히 오르내린다. 봉우리와 골이 있어야 스카이라인으로 읽힌다
    const wave = f.noise(u, 0, 128, 256, 50) * 0.55 + roll() ** 2 * 0.6;
    const top = Math.round(tops[0] + (tops[1] - tops[0]) * wave);
    const step = 3 + Math.floor(roll() * 3);
    block(u, w, 0, top, step);
    const kind = roll();
    if (kind < 0.35 && w > 18) {
      const inner = Math.round(w * 0.6);
      const up = top + 8 + Math.floor(roll() * 18);
      block(u + Math.round((w - inner) * roll()), inner, top, up, step);
      roof(u + 4, inner - 4, up, step);
    } else if (kind < 0.5) {
      // 무너진 모서리: 3텍셀 덩어리로 뜯겨 나갔다
      for (let x = 0; x < w * 0.6; x += 3) {
        const bite = Math.round((1 - x / (w * 0.6)) * 20 * (0.5 + roll() * 0.5));
        for (let y = 0; y <= bite; y++) {
          for (let dx = 0; dx < 3; dx++) {
            const i = (H - 1 - (top - y)) * W + ((u - 1 + x + dx + W) % W);
            s.step[i] = -1;
            s.light[i] = 0;
          }
        }
        if (roll() < 0.4) s.rect(u + x, top - bite, 1, 4, step - 2);
      }
    } else roof(u, w, top, step);
    u += w + (roll() < gaps ? 4 + Math.floor(roll() * 26) : 0);
  }
  landmark?.(s);

  for (let i = 0; i < signs; i++) {
    // 고른 간격에서 조금씩 어긋나게 놓는다
    const u = Math.round(((i + 0.2 + roll() * 0.6) * W) / signs);
    let top = H - 1;
    while (top > 0 && (s.step[(H - 1 - top) * W + u] ?? -1) < 0) top--;
    const color = roll() < 0.5 ? street.neon[0] : street.neon[1];
    // 낮은 건물의 간판은 짧게 둔다. 길면 난간에 가려 끊긴다
    const marks = 3 + Math.floor(roll() * (top < 104 ? 1 : 4));
    const w = pitch + 1 + Math.floor(roll() * 4);
    const foot = top - 4 - marks * (w + 1);
    s.rect(u, foot, w + 2, marks * (w + 1) + 2, 1);
    for (let m = 0; m < marks; m++) {
      // 글자처럼 보이는 획. 멀어서 읽히지 않는다
      const v = foot + 2 + m * (w + 1);
      const shape = roll();
      if (shape < 0.75) s.glow(u + 1, v + w - 2, w, 1, color);
      if (shape > 0.35) s.glow(u + 1, v, w, 1, color);
      s.glow(u + 1 + Math.floor(roll() * w), v, 1, w - 1, color);
      if (roll() < 0.4) s.glow(u + 1, v, 1, w - 1, color);
      if (roll() < 0.35) s.glow(u + 2, v + Math.floor(w / 2), w - 2, 1, color);
    }
  }
  return s;
}

/** 멈춘 기중기 */
const crane =
  (u: number, base: number, height: number, arm: number) =>
  (s: Sheet): void => {
    s.rect(u, base, 3, height, 2);
    for (let v = base; v < base + height; v += 4) s.rect(u + 1, v, 1, 2, 4);
    const top = base + height;
    s.rect(u - Math.round(arm * 0.3), top, arm, 2, 2);
    s.rect(u, top + 2, 2, 8, 2);
    for (let i = 0; i < 8; i++) s.rect(u + 2 + i * 3, top + 9 - i, 3, 1, 2);
    s.rect(u + Math.round(arm * 0.55), top - 18, 1, 18, 2);
  };

/** 기울어진 채 멈춘 거대한 탑과 거기 걸린 부서진 고리 */
const leaningTower =
  (u: number) =>
  (s: Sheet): void => {
    for (let v = 0; v < 214; v++) {
      const w = Math.round(30 - v * 0.09);
      const x = u + Math.round(v * 0.13);
      s.rect(x, v, w, 1, v % 26 < 2 ? 5 : 4);
      s.rect(x + w - 6, v, 6, 1, 3);
      if (v % 13 === 5 && v > 60) s.rect(x + 4, v, w - 13, 2, 3);
    }
    for (let a = 0.08; a < 0.8; a += 0.0015) {
      const angle = a * Math.PI * 2;
      s.rect(u + 34 + Math.cos(angle) * 58, 150 + Math.sin(angle) * 22, 3, 4, 4);
    }
    s.glow(u + 40, 209, 3, 3, 0xffb35c);
  };

const LAYERS: readonly Layer[] = [
  { seed: 7, tops: [58, 98], widths: [34, 70], lit: 0.24, signs: 3, pitch: 5, gaps: 0.3 },
  {
    seed: 2,
    tops: [72, 122],
    widths: [26, 52],
    lit: 0.2,
    signs: 3,
    pitch: 4,
    gaps: 0.4,
    landmark: crane(560, 80, 66, 60),
  },
  { seed: 3, tops: [96, 160], widths: [22, 46], lit: 0.16, signs: 3, pitch: 4, gaps: 0.5 },
  {
    seed: 4,
    tops: [116, 196],
    widths: [20, 44],
    lit: 0.12,
    signs: 1,
    pitch: 3,
    gaps: 0.6,
    landmark: crane(300, 130, 60, 54),
  },
  {
    seed: 5,
    tops: [120, 200],
    widths: [30, 64],
    lit: 0.05,
    signs: 0,
    pitch: 3,
    gaps: 0.7,
    landmark: leaningTower(512),
  },
];

export default LAYERS.map(
  (layer, i): Asset =>
    defineAsset({
      id: `far/city-${i + 1}`,
      size: [W, H],
      maps: { relief: 0 },
      paint(pb, _rough, light) {
        const { step, light: lit } = paintLayer(layer);
        step.forEach((n, at) => {
          if (n < 0) return;
          pb.brush({ z: 0.5 }).put(at % W, Math.floor(at / W), R.far[Math.min(8, n)] ?? 0);
          const color = lit[at] ?? 0;
          light.set([color >> 16, (color >> 8) & 255, color & 255], at * 3);
        });
      },
    }),
);
