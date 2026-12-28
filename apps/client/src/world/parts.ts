import type { Fitting } from '@caravan/shared';
import { createRng, FITTINGS, fittingAt, TEXELS_PER_METER } from '@caravan/shared';
import type { BufferGeometry } from 'three/webgpu';
import type { Uv, Vec } from '../engine/geometry.ts';
import { Quads } from '../engine/geometry.ts';

const M = 1 / TEXELS_PER_METER;
/** 도트 격자에 맞춘다. 깨진 모서리가 매끈한 사선이 되지 않게 */
const snap = (v: number): number => Math.round(v * 16) / 16;

/** 벽에 뜯긴 자리. 위 모서리에서 잰 폭과 높이 */
export interface Bite {
  readonly side: 'left' | 'right';
  readonly w: number;
  readonly h: number;
}

/**
 * 건물 하나를 부품으로 짓는다. 재질마다 도형 하나로 모으므로 부품을 늘려도 그리는 횟수는 그대로다.
 * 따로 적지 않으면 x는 가운데, y는 바닥, z는 앞면이다.
 */
export class Building<Id extends string> {
  readonly #quads = new Map<Id | 'steel' | 'fittings', Quads>();
  readonly #rng: () => number;

  constructor(seed: number) {
    this.#rng = createRng(seed);
  }

  *shapes(): Generator<readonly [Id | 'steel' | 'fittings', BufferGeometry]> {
    for (const [id, quads] of this.#quads) yield [id, quads.build()];
  }

  // ── 덩어리 ──────────────────────────────

  /** 상자. 무늬는 자리에서 나오므로 나란한 상자끼리 이어진다 */
  block(id: Id | 'steel', w: number, h: number, d: number, x: number, y: number, z: number): void {
    this.#slab(id, x - w / 2, x + w / 2, y, y + h, z - d, z);
  }

  /**
   * 무너진 층: 앞벽과 옆벽이 뜯겨 안쪽 바닥과 뒷벽, 휜 철근이 드러난다.
   * course는 벽돌 한 단의 높이
   */
  ruin(
    id: Id,
    inside: Id,
    [w, h, d]: Vec,
    [x, y, z]: Vec,
    { side, w: cut, h: deep }: Bite,
    course = 0.25,
  ): void {
    const [l, r] = [x - w / 2, x + w / 2];
    const thick = 0.3;
    const way = side === 'left' ? 1 : -1;
    const open = side === 'left' ? l : r;
    this.#slab(id, l, r, y, y + 0.18, z - d, z);
    // 뒷벽도 위가 들쭉날쭉하고, 성한 쪽에는 지붕이 남아 있다
    for (let from = l + 0.1; from < r - 0.1; from += 0.5) {
      const near = side === 'left' ? (from - l) / w : (r - from) / w;
      const tall = snap(h * Math.min(0.96, 0.62 + near * 0.6) - this.#rng() * 0.3);
      this.#slab(inside, from, Math.min(r - 0.1, from + 0.5), y, y + tall, z - d, z - d + thick);
    }
    const roof = [open + way * (cut + 0.35), side === 'left' ? r : l] as const;
    this.#slab(id, Math.min(...roof), Math.max(...roof), y + h, y + h + 0.15, z - d, z + 0.06);
    // 성한 쪽 옆벽
    const far = side === 'left' ? r : l;
    this.#slab(id, Math.min(far, far - way * thick), Math.max(far, far - way * thick), y, y + h, z - d, z);
    const rows = Math.round(h / course);
    let last = 0;
    let held = false;
    for (let i = 0; i < rows; i++) {
      const low = y + i * course;
      const up = Math.max(0, (i + 1) * course - (h - deep)) / deep;
      let torn = up > 0 ? snap(cut * up ** 0.6 + (this.#rng() - 0.5) * 0.8) : 0;
      // 두어 단이 한꺼번에 떨어져 나간 자리가 있어야 층계로 보이지 않는다
      held = torn > 0 && last > 0 && !held && this.#rng() < 0.45;
      if (held) torn = last;
      last = torn;
      const from = open + way * Math.max(0, torn);
      const [a, b] = way > 0 ? [from, far] : [far, from];
      this.#slab(id, a, b, low, low + course, z - thick, z);
      // 옆벽은 안쪽으로 물러나며 무너진다
      const back = up > 0 ? snap(Math.min(d - 0.3, d * 0.75 * up ** 0.5 + this.#rng() * 0.25)) : 0;
      const wall = [open, open + way * thick] as const;
      if (back < d) this.#slab(id, Math.min(...wall), Math.max(...wall), low, low + course, z - d, z - back);
      if (torn > 0.2 && i % 2 === 0) {
        const bend = 0.1 + this.#rng() * 0.18;
        const tip = from - way * Math.min(torn, 0.25 + this.#rng() * 0.3);
        this.bar([from, low + 0.1, z - 0.15], [tip, low + 0.1 - bend, z - 0.12], 0.02);
      }
    }
    // 바닥에 떨어진 조각
    for (let i = 0; i < 6; i++) {
      const size = 0.12 + this.#rng() * 0.2;
      this.block(
        id,
        snap(size * 1.5),
        snap(size),
        size,
        open + way * (0.35 + this.#rng() * cut),
        y + 0.18,
        z - 0.35 - this.#rng() * d * 0.4,
      );
    }
  }

  /** 옥상 난간벽. 오른쪽 끝의 torn 미터가 무너져 철근이 남았다 */
  parapet(id: Id, from: number, to: number, y: number, z: number, h: number, torn: number): void {
    for (let x = from; x < to - 0.01; x += 0.25) {
      const lost = Math.max(0, (x + 0.25 - (to - torn)) / torn);
      const tall = Math.max(0.0625, snap(h * (1 - lost ** 0.7) + (lost ? (this.#rng() - 0.5) * 0.3 : 0)));
      this.#slab(id, x, Math.min(to, x + 0.25), y, y + tall, z - 0.25, z + 0.04);
      if (lost > 0.2 && this.#rng() < 0.5)
        this.bar([x + 0.1, y, z - 0.1], [x + 0.1 + this.#rng() * 0.2, y + tall + 0.35, z - 0.1], 0.02);
    }
    this.#slab(id, from - 0.04, to - torn, y + h, y + h + 0.09, z - 0.3, z + 0.1);
  }

  /** 벽 위에 두른 갓돌. 이가 빠진 칸이 있다 */
  coping(id: Id, from: number, to: number, y: number, z: number, d = 0.35): void {
    for (let x = from; x < to - 0.01; x += 0.75) {
      const chipped = this.#rng() < 0.14;
      this.#slab(id, x, Math.min(to, x + 0.75), y, y + (chipped ? 0.0625 : 0.1875), z - d, z + 0.08);
    }
  }

  // ── 옥상 ────────────────────────────────

  /** 물탱크: 다리, 통, 테, 뾰족한 뚜껑, 사다리 */
  tank(id: Id, r: number, h: number, [x, y, z]: Vec, leg = 0.9): void {
    const feet = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [x + sx * r * 0.7, z + sz * r * 0.7] as const));
    for (const [fx, fz] of feet) this.bar([fx, y, fz], [fx, y + leg, fz], 0.05);
    const [a, b] = [x - r * 0.7, x + r * 0.7];
    this.bar([a, y + 0.08, z + r * 0.7], [b, y + leg - 0.06, z + r * 0.7], 0.025);
    this.bar([b, y + 0.08, z + r * 0.7], [a, y + leg - 0.06, z + r * 0.7], 0.025);
    this.block('steel', r * 2.1, 0.08, r * 2.1, x, y + leg, z + r * 1.05);
    const base = y + leg + 0.08;
    this.#tube(id, [x, base, z], [x, base + h, z], r, 14);
    for (const at of [0.12, 0.5, 0.86]) {
      const band = base + h * at;
      this.#tube('steel', [x, band, z], [x, band + 0.05, z], r + 0.02, 14);
    }
    this.#cone('steel', [x, base + h, z], r + 0.07, r * 0.55, 14);
    this.block('steel', 0.14, 0.12, 0.14, x, base + h + r * 0.5, z + 0.07);
    this.ladder(x + r * 0.35, y, y + leg + h, z + r + 0.1);
    this.pipe('steel', 0.05, [
      [x - r * 0.3, base, z],
      [x - r * 0.3, y, z],
    ]);
  }

  /** 고깔 쓴 배기구. @returns 김이 나올 자리 */
  chimney(h: number, [x, y, z]: Vec, r = 0.14): Vec {
    this.#tube('steel', [x, y, z], [x, y + h, z], r, 8);
    this.#tube('steel', [x, y, z], [x, y + 0.08, z], r * 1.6, 8);
    this.#cone('steel', [x, y + h + 0.1, z], r * 1.9, 0.14, 8);
    for (const s of [-1, 1]) this.bar([x + s * r, y + h - 0.05, z], [x + s * r, y + h + 0.12, z], 0.015);
    return [x, y + h + 0.1, z];
  }

  /** 옥상 환풍 상자: 앞에 날개, 위에 꺾인 덕트 */
  blower(id: Id, [x, y, z]: Vec, way: 1 | -1 = 1, rise = 0.45): void {
    this.block('steel', 1.2, 0.12, 0.9, x, y, z + 0.02);
    this.block(id, 1.1, 0.95, 0.85, x, y + 0.12, z);
    this.face('fan', x - way * 0.1, y + 0.2, z);
    this.duct(id, 0.36, [
      [x + way * 0.35, y + 1, z - 0.4],
      [x + way * 0.35, y + 1 + rise, z - 0.4],
      [x + way * 1.15, y + 1 + rise, z - 0.4],
      [x + way * 1.15, y + 0.18, z - 0.4],
    ]);
  }

  /** 옥상으로 나오는 계단실. 지붕이 기울었다 */
  hut(id: Id, w: number, h: number, [x, y, z]: Vec, kind: 'door' | 'door-red' | 'door-grey' = 'door'): void {
    this.block(id, w, h, 1.6, x, y, z);
    this.face(kind, x - w * 0.12, y, z);
    const [l, r] = [x - w / 2 - 0.15, x + w / 2 + 0.15];
    const [low, high] = [y + h, y + h + 0.45];
    const top: readonly Vec[] = [
      [l, low, z + 0.25],
      [r, high, z + 0.25],
      [r, high, z - 1.7],
      [l, low, z - 1.7],
    ];
    this.#sheet('corrugated' as Id, top, 0.07);
    // 벽의 윗선을 지붕의 기울기에 맞춘다
    for (let at = x - w / 2; at < x + w / 2 - 0.001; at += w / 16)
      this.#slab(id, at, at + w / 16, low, low + (0.45 * (at - l)) / (r - l) - 0.03, z - 1.6, z);
  }

  /** 안테나: 기둥, 가로 살, 버팀줄 */
  antenna(h: number, [x, y, z]: Vec, arms = 4): void {
    this.bar([x, y, z], [x, y + h, z], 0.03);
    for (let i = 0; i < arms; i++) {
      const half = 0.5 - i * 0.09;
      const at = y + h - 0.12 - i * 0.22;
      this.bar([x - half, at, z], [x + half, at, z], 0.018);
    }
    for (const s of [-1, 1]) this.bar([x, y + h * 0.6, z], [x + s * h * 0.28, y, z - 0.1], 0.012);
  }

  // ── 벽 ──────────────────────────────────

  /** 그림을 벽에 붙인다. x는 가운데, y는 아래 */
  face(name: Fitting, x: number, y: number, z: number, flip = false): void {
    const [w, h] = FITTINGS[name];
    const [u0, u1] = [fittingAt(name) * M, (fittingAt(name) + w) * M];
    const [a, b] = flip ? [u1, u0] : [u0, u1];
    const [l, r, t] = [x - (w * M) / 2, x + (w * M) / 2, y + h * M];
    this.#of('fittings').add(
      [
        [l, y, z + 0.012],
        [r, y, z + 0.012],
        [r, t, z + 0.012],
        [l, t, z + 0.012],
      ],
      [
        [a, 0],
        [b, 0],
        [b, h * M],
        [a, h * M],
      ],
    );
  }

  /** 창: 튀어나온 문설주와 창턱이 그림자를 만든다 */
  window(id: Id, kind: Extract<Fitting, `window-${string}`>, x: number, y: number, z: number): void {
    this.face(kind, x, y, z, this.#rng() < 0.5);
    this.#slab(id, x - 0.66, x + 0.66, y - 0.125, y, z, z + 0.16);
    this.#slab(id, x - 0.6, x + 0.6, y + 1.25, y + 1.4375, z, z + 0.12);
    for (const s of [-1, 1])
      this.#slab(id, x + s * 0.55 - 0.05, x + s * 0.55 + 0.05, y, y + 1.25, z, z + 0.08);
  }

  /** 철문과 디딤돌, 비막이 */
  entry(id: Id, x: number, y: number, z: number, kind: 'door' | 'door-red' | 'door-grey' = 'door'): void {
    this.face(kind, x, y, z);
    for (const s of [-1, 1]) this.#slab(id, x + s * 0.53 - 0.06, x + s * 0.53 + 0.06, y, y + 2.1, z, z + 0.1);
    this.#slab('steel', x - 0.75, x + 0.75, y + 2.12, y + 2.18, z, z + 0.6);
    for (const s of [-1, 1]) this.bar([x + s * 0.65, y + 2.12, z + 0.5], [x + s * 0.65, y + 1.75, z], 0.02);
  }

  /** 실외기: 받침대, 몸통, 벽을 타고 내려가는 물 빼는 관 */
  ac(x: number, y: number, z: number, drain = 1.2, kind: 'ac' | 'ac-old' = 'ac', flip = false): void {
    const [w, h] = [FITTINGS.ac[0] * M, FITTINGS.ac[1] * M];
    this.#slab('steel', x - w / 2, x + w / 2, y, y + h, z + 0.08, z + 0.46);
    this.face(kind, x, y, z + 0.46, flip);
    this.#slab('steel', x - w / 2, x + w / 2, y - 0.07, y, z, z + 0.44);
    for (const s of [-1, 1]) {
      const at = x + s * w * 0.36;

      this.bar([at, y - 0.36, z], [at, y - 0.05, z + 0.4], 0.03);
    }
    if (drain > 0)
      this.pipe('steel', 0.025, [
        [x + w / 2 - 0.06, y + 0.1, z + 0.12],
        [x + w / 2 + 0.08, y + 0.1, z + 0.05],
        [x + w / 2 + 0.08, y - drain, z + 0.05],
      ]);
  }

  /** 벽에 묶은 관. 꺾이는 자리에 이음쇠, 긴 구간에 고리 */
  pipe(id: Id | 'steel', r: number, path: readonly Vec[]): void {
    path.forEach((b, i) => {
      const a = path[i - 1];
      if (!a) return;
      this.#tube(id, a, b, r, 6);
      const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      for (let at = 0.7; at < long - 0.3; at += 1.4) {
        const [x, y, z] = a.map((v, k) => v + ((b[k] ?? 0) - v) * (at / long)) as unknown as Vec;
        this.block('steel', r * 2.8, r * 1.4, r * 2.8, x, y - r * 0.7, z + r * 1.4);
      }
      if (i < path.length - 1)
        this.block(id, r * 2.7, r * 2.7, r * 2.7, b[0], b[1] - r * 1.35, b[2] + r * 1.35);
    });
  }

  /** 네모난 덕트. 이음매마다 테가 있다 */
  duct(id: Id, size: number, path: readonly Vec[]): void {
    const s = size / 2;
    path.forEach((b, i) => {
      const a = path[i - 1];
      if (!a) return;
      const low = a.map((v, k) => Math.min(v, b[k] ?? v) - s) as unknown as Vec;
      const high = a.map((v, k) => Math.max(v, b[k] ?? v) + s) as unknown as Vec;
      this.#slab(id, low[0], high[0], low[1], high[1], low[2], high[2]);
      const axis = [0, 1, 2].find((k) => a[k] !== b[k]) ?? 0;
      for (let at = (low[axis] ?? 0) + 0.8; at < (high[axis] ?? 0) - 0.4; at += 0.9) {
        const [from, to] = [[...low], [...high]] as [number[], number[]];
        for (const k of [0, 1, 2]) {
          from[k] = k === axis ? at : (low[k] ?? 0) - 0.035;
          to[k] = k === axis ? at + 0.07 : (high[k] ?? 0) + 0.035;
        }
        this.#slab('steel', from[0] ?? 0, to[0] ?? 0, from[1] ?? 0, to[1] ?? 0, from[2] ?? 0, to[2] ?? 0);
      }
    });
  }

  /** 난간. gap은 살이 빠지고 가로대가 처진 칸의 번호 */
  railing(from: number, to: number, y: number, z: number, gap = -1): void {
    const count = Math.max(1, Math.round((to - from) / 0.75));
    const step = (to - from) / count;
    for (let i = 0; i <= count; i++) {
      const x = from + i * step;
      this.bar([x, y, z], [x, y + 0.9, z], 0.035);
      if (i === count) break;
      const drop = i === gap ? 0.4 : 0;
      for (const at of [0.45, 0.9]) this.bar([x, y + at, z], [x + step, y + at - drop * at, z], 0.025);
    }
  }

  ladder(x: number, from: number, to: number, z: number): void {
    for (const s of [-0.18, 0.18]) this.bar([x + s, from, z], [x + s, to, z], 0.022);
    for (let y = from + 0.2; y < to; y += 0.3) this.bar([x - 0.18, y, z], [x + 0.18, y, z], 0.018);
  }

  // ── 가게 앞 ──────────────────────────────

  /** 셔터: 말아 넣는 통, 양쪽 홈, 살. open만큼 올라가 있고 안은 어둡다 */
  shutter(id: Id, slats: Id, w: number, h: number, open: number, [x, y, z]: Vec): void {
    const [l, r] = [x - w / 2, x + w / 2];
    this.#slab(id, l - 0.15, r + 0.15, y + h, y + h + 0.42, z, z + 0.3);
    for (const [a, b] of [
      [l - 0.12, l],
      [r, r + 0.12],
    ] as const)
      this.#slab('steel', a, b, y, y + h, z, z + 0.16);
    const low = y + h * open;
    this.#slab(slats, l, r, low, y + h, z, z + 0.07);
    this.#slab('steel', l, r, low, low + 0.09, z, z + 0.12);
    // 덜 닫힌 틈의 속: 검정이 아니라 차가운 그늘
    if (open > 0) this.#slab('steel', l, r, y, low, z - 0.02, z + 0.004);
  }

  /** 간판을 세우는 철골. 뒤로 버팀대가 있고, sheet를 주면 찢긴 판이 남아 있다 */
  scaffold(w: number, h: number, [x, y, z]: Vec, sheet?: Id): void {
    const [l, r] = [x - w / 2, x + w / 2];
    const bays = Math.max(1, Math.round(w / 1.1));
    for (let i = 0; i <= bays; i++) {
      const at = l + (w * i) / bays;
      this.bar([at, y - 0.25, z], [at, y + h, z], 0.04);
      this.bar([at, y + h * 0.75, z], [at, y, z - 0.9], 0.03);
      if (i === bays) break;
      const next = l + (w * (i + 1)) / bays;
      this.bar([at, y + (i % 2 ? h : 0.1), z], [next, y + (i % 2 ? 0.1 : h), z], 0.02);
    }
    for (const at of [0.12, 0.55, 1]) this.bar([l - 0.12, y + h * at, z], [r + 0.12, y + h * at, z], 0.03);
    if (!sheet) return;
    for (let i = 0; i < bays * 2; i++) {
      const [a, b] = [l + (w * i) / bays / 2, l + (w * (i + 1)) / bays / 2];
      const torn = this.#rng();
      if (torn < 0.22) continue;
      this.#slab(sheet, a, b, y + h * (torn < 0.5 ? 0.45 : 0.14), y + h * 0.98, z + 0.04, z + 0.09);
    }
  }

  /** 벽에 붙은 지그재그 비상계단. floors는 층참의 높이들 */
  escape(tread: Id, from: number, to: number, floors: readonly number[], z: number): void {
    const reach = 1.05;
    floors.forEach((y, i) => {
      // 아래층에서 올라오는 자리는 뚫려 있다
      const [gap0, gap1] = i === 0 ? [to, to] : i % 2 ? [to - 1.7, to - 0.5] : [from + 0.5, from + 1.7];
      this.#slab(tread, from, gap0, y - 0.08, y, z, z + reach);
      this.#slab(tread, gap1, to, y - 0.08, y, z, z + reach);
      this.#slab(tread, gap0, gap1, y - 0.08, y, z + 0.8, z + reach);
      this.#slab('steel', from, to, y - 0.18, y - 0.08, z + reach - 0.06, z + reach);
      this.railing(from, to, y, z + reach - 0.05, i === 1 ? 1 : -1);
      for (const x of [from + 0.1, to - 0.1]) this.bar([x, y - 0.75, z], [x, y - 0.1, z + reach - 0.1], 0.03);
      const next = floors[i + 1];
      if (next === undefined) return;
      const [a, b] = i % 2 ? [to - 0.3, from + 0.5] : [from + 0.3, to - 0.5];
      this.flight('steel', a, b, y, next, z + 0.45, 0.6);
    });
    const [first] = floors;
    if (first !== undefined)
      this.ladder(from + 0.35, Math.max(0.9, first - 2.2), first + 0.9, z + reach + 0.02);
  }

  /** 곧은 계단 한 줄. a에서 b로 오른다 */
  flight(id: Id | 'steel', a: number, b: number, y0: number, y1: number, z: number, w: number): void {
    const steps = Math.round((y1 - y0) / 0.22);
    for (let i = 1; i <= steps; i++) {
      const [x, y] = [a + ((b - a) * (i - 0.5)) / steps, y0 + ((y1 - y0) * i) / steps];
      const run = Math.abs(b - a) / steps;
      this.#slab(id, x - run / 2, x + run / 2, y - 0.06, y, z - w / 2, z + w / 2);
    }
    for (const s of [-1, 1]) {
      const at = z + (s * w) / 2;
      this.bar([a, y0, at], [b, y1, at], 0.045);
      this.bar([a, y0 + 0.85, at], [b, y1 + 0.85, at], 0.022);
      // 손잡이를 받치는 기둥
      const posts = Math.max(2, Math.round(steps / 4));
      for (let i = 0; i <= posts; i++) {
        const [x, y] = [a + ((b - a) * i) / posts, y0 + ((y1 - y0) * i) / posts];
        this.bar([x, y, at], [x, y + 0.85, at], 0.022);
      }
    }
  }

  /** 기울어진 가리개. 앞단이 늘어진다 */
  canopy(id: Id, w: number, [x, y, z]: Vec, reach = 1.1): void {
    const [l, r] = [x - w / 2, x + w / 2];
    this.#sheet(
      id,
      [
        [l, y - 0.35, z + reach],
        [r, y - 0.35, z + reach],
        [r, y, z],
        [l, y, z],
      ],
      0.04,
    );
    for (let i = 0; i * 0.25 < w; i++) {
      const drop = snap(0.16 + this.#rng() * 0.12);
      const from = l + i * 0.25;
      this.#slab(id, from, Math.min(r, from + 0.25), y - 0.35 - drop, y - 0.33, z + reach - 0.03, z + reach);
    }
    for (const at of [l + 0.05, r - 0.05])
      this.bar([at, y - 0.9, z], [at, y - 0.37, z + reach - 0.05], 0.022);
  }

  // ── 도형 ────────────────────────────────

  /** 네모난 막대. 비스듬해도 된다 */
  bar(a: Vec, b: Vec, r: number): void {
    // 1텍셀보다 가늘면 토막 난 점선이 된다
    this.#tube('steel', a, b, Math.max(r, 0.023), 4);
  }

  #of(id: Id | 'steel' | 'fittings'): Quads {
    let quads = this.#quads.get(id);
    if (!quads) {
      quads = new Quads();
      this.#quads.set(id, quads);
    }
    return quads;
  }

  #slab(id: Id | 'steel', l: number, r: number, b: number, t: number, k: number, f: number): void {
    if (r - l < 1e-4 || t - b < 1e-4) return;
    const quads = this.#of(id);
    const add = (corners: readonly [Vec, Vec, Vec, Vec], flat: (p: Vec) => Uv): void =>
      quads.add(corners, corners.map(flat) as [Uv, Uv, Uv, Uv]);
    const front = ([x, y]: Vec): Uv => [x, y];
    const side = ([, y, z]: Vec): Uv => [z, y];
    const top = ([x, , z]: Vec): Uv => [x, -z];
    add(
      [
        [l, b, f],
        [r, b, f],
        [r, t, f],
        [l, t, f],
      ],
      front,
    );
    add(
      [
        [r, b, k],
        [l, b, k],
        [l, t, k],
        [r, t, k],
      ],
      front,
    );
    add(
      [
        [r, b, f],
        [r, b, k],
        [r, t, k],
        [r, t, f],
      ],
      side,
    );
    add(
      [
        [l, b, k],
        [l, b, f],
        [l, t, f],
        [l, t, k],
      ],
      side,
    );
    add(
      [
        [l, t, f],
        [r, t, f],
        [r, t, k],
        [l, t, k],
      ],
      top,
    );
    add(
      [
        [l, b, k],
        [r, b, k],
        [r, b, f],
        [l, b, f],
      ],
      top,
    );
  }

  /** 두께가 있는 기운 판. 꼭짓점은 앞 왼쪽부터 위에서 보아 반시계 방향 */
  #sheet(id: Id, top: readonly Vec[], thick: number): void {
    const [a, b, c, d] = top as [Vec, Vec, Vec, Vec];
    const under = ([x, y, z]: Vec): Vec => [x, y - thick, z];
    const quads = this.#of(id);
    const flat = ([x, , z]: Vec): Uv => [x, -z];
    const front = ([x, y]: Vec): Uv => [x, y];
    const side = ([, y, z]: Vec): Uv => [z, y];
    const add = (corners: readonly [Vec, Vec, Vec, Vec], uv: (p: Vec) => Uv): void =>
      quads.add(corners, corners.map(uv) as [Uv, Uv, Uv, Uv]);
    add([a, b, c, d], flat);
    add([under(d), under(c), under(b), under(a)], flat);
    add([under(a), under(b), b, a], front);
    add([under(b), under(c), c, b], side);
    add([under(d), under(a), a, d], side);
    add([under(c), under(d), d, c], front);
  }

  #tube(id: Id | 'steel', a: Vec, b: Vec, r: number, sides: number): void {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const dir = [(b[0] - a[0]) / long, (b[1] - a[1]) / long, (b[2] - a[2]) / long] as const;
    // 막대에 수직인 두 축
    const flat = Math.abs(dir[2]) > 0.9;
    const u = flat ? ([1, 0, 0] as const) : norm(cross(dir, [0, 0, 1]));
    const v = cross(dir, u);
    const point = (at: Vec, i: number): Vec => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle) * r, Math.sin(angle) * r];
      return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s];
    };
    const round = (Math.PI * 2 * r) / sides;
    const quads = this.#of(id);
    for (let i = 0; i < sides; i++)
      quads.add(
        [point(a, i), point(a, i + 1), point(b, i + 1), point(b, i)],
        [
          [i * round, 0],
          [(i + 1) * round, 0],
          [(i + 1) * round, long],
          [i * round, long],
        ],
      );
  }

  #cone(id: Id | 'steel', [x, y, z]: Vec, r: number, h: number, sides: number): void {
    const quads = this.#of(id);
    const point = (i: number): Vec => {
      const angle = -((i + 0.5) / sides) * Math.PI * 2;
      return [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];
    };
    for (let i = 0; i < sides; i++) {
      const tip: Vec = [x, y + h, z];
      quads.add(
        [point(i), point(i + 1), tip, tip],
        [
          [0, 0],
          [0.3, 0],
          [0.15, h],
          [0.15, h],
        ],
      );
    }
  }
}

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: Vec): Vec => {
  const long = Math.hypot(...a);
  return [a[0] / long, a[1] / long, a[2] / long];
};
