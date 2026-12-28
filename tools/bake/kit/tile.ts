import type { PixelBuf, Ramp } from './pixelcore.ts';

/**
 * 경계에서 이어지는 재질을 칠한다.
 * pixelcore의 patternOf는 위치 난수가 감기지 않아 반복하면 경계가 보인다. 여기의 무늬는 모두 크기로 감긴다.
 */
export interface Texel {
  ramp: Ramp;
  /** 램프 단계 */
  step: number;
  /** 높이, z 바이트. 양수면 앞으로 나온다. ±6 안에서 쓴다 */
  height?: number;
  /** 0 거울 … 1 완전 무광 */
  rough: number;
  /** 0..1 */
  glow?: number;
}

const BASE_Z = 128;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function paintTile(pb: PixelBuf, rough: Uint8Array, at: (u: number, v: number) => Texel | null): void {
  for (let v = 0; v < pb.h; v++) {
    for (let u = 0; u < pb.w; u++) {
      const t = at(u, v);
      if (!t) continue; // 비워 두면 구멍이 된다(도장, 스티커)
      const color = t.ramp[clamp(Math.round(t.step), 0, t.ramp.length - 1)] ?? 0;
      const z = BASE_Z - clamp(Math.round(t.height ?? 0), -6, 6);
      pb.brush({ z: z / 255, emis: Math.round((t.glow ?? 0) * 255) }).put(u, v, color);
      rough[v * pb.w + u] = Math.round(clamp(t.rough, 0.04, 1) * 255);
    }
  }
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;
const smooth = (t: number): number => t * t * (3 - 2 * t);

export interface Field {
  /** 칸 (x, y)의 고정 난수, 0..1. 칸 번호는 부르는 쪽이 감는다 */
  hash(x: number, y: number, salt: number): number;
  /** 부드러운 얼룩, 0..1. 칸 크기는 텍스처 크기를 나눠떨어뜨려야 한다 */
  noise(u: number, v: number, cellU: number, cellV: number, salt: number): number;
  /** 크기가 다른 얼룩을 겹치고 2텍셀 단위로 가장자리를 깬 것. 매끈한 물방울 모양은 곰팡이로 읽힌다 */
  patches(u: number, v: number, cell: number, salt: number): number;
  /** 불규칙한 칸. edge는 칸 경계까지의 거리(텍셀), id는 칸의 난수 */
  cells(u: number, v: number, cell: number, salt: number): { edge: number; id: number };
  /** 2 × size 텍셀 덩어리로만 찍히는 점. share는 덮는 비율. 한 텍셀짜리 잡티를 만들지 않는다 */
  specks(u: number, v: number, share: number, salt: number, size?: number): boolean;
}

export function createField(w: number, h: number, seed: number): Field {
  const whole = (size: number, cell: number): number => {
    const n = size / cell;
    if (!Number.isInteger(n)) throw new Error(`칸 ${cell}이 크기 ${size}를 나누지 못해 경계가 끊긴다`);
    return n;
  };
  const hash: Field['hash'] = (x, y, salt) => {
    let n =
      Math.imul(x + 1, 0x27d4eb2d) ^
      Math.imul(y + 1, 0x165667b1) ^
      Math.imul(salt + seed * 97 + 1, 0x9e3779b1);
    n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
    n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const noise: Field['noise'] = (u, v, cellU, cellV, salt) => {
    const [nx, ny] = [whole(w, cellU), whole(h, cellV)];
    const [x, y] = [u / cellU, v / cellV];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smooth(x - ix), smooth(y - iy)];
    const p = (i: number, j: number): number => hash(mod(ix + i, nx), mod(iy + j, ny), salt);
    return (p(0, 0) * (1 - fx) + p(1, 0) * fx) * (1 - fy) + (p(0, 1) * (1 - fx) + p(1, 1) * fx) * fy;
  };
  return {
    hash,
    noise,
    patches: (u, v, cell, salt) =>
      noise(u, v, cell, cell, salt) * 0.55 +
      noise(u, v, cell / 2, cell / 2, salt + 1) * 0.26 +
      noise(u, v, cell / 4, cell / 4, salt + 2) * 0.19 +
      (hash(Math.floor(u / 2), Math.floor(v / 2), salt + 3) - 0.5) * 0.06,
    cells(u, v, cell, salt) {
      const [nx, ny] = [whole(w, cell), whole(h, cell)];
      const [ix, iy] = [Math.floor(u / cell), Math.floor(v / cell)];
      let [f1, f2, id] = [1e9, 1e9, 0];
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [cx, cy] = [mod(ix + i, nx), mod(iy + j, ny)];
          const px = (ix + i + 0.15 + 0.7 * hash(cx, cy, salt)) * cell;
          const py = (iy + j + 0.15 + 0.7 * hash(cx, cy, salt + 1)) * cell;
          const d = Math.hypot(u + 0.5 - px, v + 0.5 - py);
          if (d < f1) [f2, f1, id] = [f1, d, hash(cx, cy, salt + 2)];
          else if (d < f2) f2 = d;
        }
      }
      return { edge: (f2 - f1) / 2, id };
    },
    specks(u, v, share, salt, size = 1) {
      const row = Math.floor(v / size);
      const shift = Math.floor(hash(0, row, salt) * 4) * 2;
      return hash(Math.floor(mod(u + shift, w) / 2), row, salt + 1) < share;
    },
  };
}
