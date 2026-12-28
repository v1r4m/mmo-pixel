import { RAMPS, REGIONS } from '../ramps.ts';
import type { Asset } from './asset.ts';
import { defineAsset } from './asset.ts';
import type { Point, Stroke } from './hangul.ts';
import { syllable } from './hangul.ts';
import type { Ramp } from './pixelcore.ts';
import { createField, paintTile } from './tile.ts';

const street = REGIONS['neon-shallows'];
/** 한 장면의 네온은 두 색과 따뜻한 색 하나뿐이다 (02 §6) */
export const HUES = { pink: street.neon[0], cyan: street.neon[1], warm: street.warm } as const;
export type Hue = keyof typeof HUES;

/** 두 텍셀 관과, 작은 글자에 쓰는 한 텍셀 관 */
const TUBE = 1.05;
const THIN = 0.55;

interface Tube {
  stroke: Stroke;
  hue: Hue;
  group: number;
  /** 관의 반지름, 텍셀 */
  radius: number;
}

/** 간판 하나에 관을 놓는 판. 좌표는 텍셀. group 0은 늘 켜져 있고, 1부터는 따로 깜빡이는 층이 된다 */
export class Tubes {
  readonly all: Tube[] = [];
  line(points: Stroke, hue: Hue, group = 0, thin = false): this {
    // 관이 격자에 맞도록 두 텍셀 관은 텍셀 경계에, 한 텍셀 관은 텍셀 가운데에 둔다
    const shift = thin ? 0.5 : 0;
    const stroke = points.map(([x, y]) => [Math.round(x) + shift, Math.round(y) + shift] as const);
    this.all.push({ stroke, hue, group, radius: thin ? THIN : TUBE });
    return this;
  }
  curve(points: Stroke, hue: Hue, group = 0, thin = false): this {
    this.all.push({ stroke: points, hue, group, radius: thin ? 0.7 : TUBE });
    return this;
  }
  /** size는 글자 칸의 한 변. dim에 든 순서의 글자는 dimGroup으로 간다 */
  text(
    text: string,
    [x, y]: Point,
    size: number,
    hue: Hue,
    { gap = 5, down = false, dim = [] as readonly number[], dimGroup = 1, group = 0, thin = false } = {},
  ): this {
    [...text].forEach((char, i) => {
      if (char === ' ') return;
      const [ox, oy] = down ? [x, y + i * (size + gap)] : [x + i * (size + gap), y];
      const to = dim.includes(i) ? dimGroup : group;
      for (const s of syllable(char)) {
        const placed = s.map(([px, py]) => [ox + px * size, oy + py * size] as const);
        if (s.length > 8) this.curve(placed, hue, to, thin);
        else this.line(placed, hue, to, thin);
      }
    });
    return this;
  }
}

function distance(x: number, y: number, stroke: Stroke): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < stroke.length; i++) {
    const [ax, ay] = stroke[i - 1] ?? [0, 0];
    const [bx, by] = stroke[i] ?? [0, 0];
    const [dx, dy] = [bx - ax, by - ay];
    const len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

const mix = (a: number, b: number, t: number): number =>
  [16, 8, 0].reduce(
    (out, s) => out | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s),
    0,
  );

/** 관에서 판으로 번지는 빛. 가까운 순서로 [거리, 세기] */
const HALO = [
  [2.1, 0.42],
  [3.6, 0.25],
  [6, 0.15],
  [10, 0.09],
] as const;

export interface SignOptions {
  id: string;
  size: readonly [number, number];
  seed: number;
  /** 판의 램프. 없으면 판 없이 관만 있다 */
  board?: Ramp;
  /** 판의 모양. 기본은 네모 전체 */
  inside?: (u: number, v: number) => boolean;
  draw: (tubes: Tubes) => void;
}

/** `sign/<id>`(판과 늘 켜진 관)와 `sign/<id>-1`, `-2`…(따로 깜빡이는 관)를 만든다. */
export function neonSign({ id, size, seed, board, inside = () => true, draw }: SignOptions): Asset[] {
  const tubes = new Tubes();
  draw(tubes);
  const [w, h] = size;
  const groups = Math.max(...tubes.all.map((t) => t.group)) + 1;

  return Array.from({ length: groups }, (_, group) =>
    defineAsset({
      id: group ? `sign/${id}-${group}` : `sign/${id}`,
      size,
      maps: { relief: 0.4 },
      paint(pb, rough, light) {
        const f = createField(w, h, seed);
        paintTile(pb, rough, (u, v) => {
          let [near, tube]: [number, Tube | undefined] = [99, undefined];
          let [mine, own]: [number, Tube | undefined] = [99, undefined];
          for (const t of tubes.all) {
            const d = distance(u + 0.5, v + 0.5, t.stroke);
            if (d < near) [near, tube] = [d, t];
            if (t.group === group && d < mine) [mine, own] = [d, t];
          }
          const glow = (hue: Hue, k: number): void => {
            const c = mix(0, HUES[hue], k);
            light.set([c >> 16, (c >> 8) & 255, c & 255], (v * w + u) * 3);
          };
          if (own && mine < own.radius) {
            const c = mix(HUES[own.hue], 0xffffff, 0.42);
            light.set([c >> 16, (c >> 8) & 255, c & 255], (v * w + u) * 3);
            // 꺼졌을 때 보이는 뿌연 유리관
            return { ramp: [mix(0x4a4e5c, HUES[own.hue], 0.22)], step: 0, height: 5, rough: 0.2 };
          }
          if (!board || !inside(u, v)) return null;
          const halo = tube?.group === group ? HALO.find(([d]) => near < d) : undefined;
          if (group && !halo) return null;
          if (halo && tube) glow(tube.hue, halo[1]);

          // 판: 테두리, 나사, 위에서 흐른 녹물, 벗겨진 칠
          const rim = !inside(u - 2, v) || !inside(u + 2, v) || !inside(u, v - 2) || !inside(u, v + 2);
          const edge = rim || u < 2 || v < 2 || u >= w - 2 || v >= h - 2;
          if (edge) return { ramp: RAMPS.steel, step: v < 2 ? 5 : 4, height: 3, rough: 0.45 };
          const reach = f.hash(u >> 1, 0, 3) < 0.3 ? h * (0.15 + 0.5 * f.hash(u >> 1, 1, 3)) : 0;
          // 칠은 테두리 가까이에서만 벗겨진다
          const worn = Math.min(u, v, w - 1 - u, h - 1 - v) < 5 && f.hash(u >> 1, v >> 1, 5) > 0.82;
          if (worn) return { ramp: RAMPS.rust, step: 3, height: -1, rough: 0.95 };
          return {
            ramp: board,
            step: 4 - (v < reach ? 1 : 0) + (f.hash(u >> 4, v >> 3, 7) > 0.8 ? 1 : 0),
            rough: 0.5,
          };
        });
      },
    }),
  );
}
