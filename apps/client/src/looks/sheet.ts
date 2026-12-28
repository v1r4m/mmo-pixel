/** Look 하나를 인물 시트로 굽는다. DOM을 쓰지 않아 Worker와 Node에서 똑같이 돈다. (docs/design/02-art-bible.md §4) */
import type { Look } from '@caravan/shared';
import { onTwo } from '../../../../vendor/pixelcore/assets/engine/body/onTwo.js';
import { stampFigure } from '../../../../vendor/pixelcore/assets/engine/body/stamps.js';
import type { Body, Figure, Joints } from '../../../../vendor/pixelcore/assets/engine/body.js';
import { createBody } from '../../../../vendor/pixelcore/assets/engine/body.js';
import type { Outfit } from './wardrobe.ts';
import { BUILDS, COLORS, HAIRS, OUTFITS } from './wardrobe.ts';

/** 한 칸, 텍셀. 발은 가운데에, 바닥에서 foot만큼 위에 선다 */
export const CELL = { w: 64, h: 80, foot: 6 } as const;
/** 보통 체격의 키, 1.75m */
export const HEIGHT = 56;

/** 화면에서 본 방향. 나머지 셋은 좌우를 뒤집어 쓴다 */
export const VIEWS = [
  { name: 'front', yaw: Math.PI / 2 },
  { name: 'front-side', yaw: Math.PI / 4 },
  { name: 'side', yaw: 0 },
  { name: 'back-side', yaw: -Math.PI / 4 },
  { name: 'back', yaw: -Math.PI / 2 },
] as const;

const WALK_CYCLE = 0.68 * HEIGHT;
const RUN_CYCLE = 1.5 * HEIGHT;

/** 시트의 열. cycle은 한 바퀴에 나아가는 텍셀 수: 이만큼 움직일 때 한 바퀴 돌리면 발이 미끄러지지 않는다 */
export const CLIPS = {
  idle: { start: 0, frames: 4, cycle: 0 },
  walk: { start: 4, frames: 8, cycle: WALK_CYCLE },
  run: { start: 12, frames: 8, cycle: RUN_CYCLE },
} as const;
export type Clip = keyof typeof CLIPS;

const COLUMNS = 20;
export const SHEET = { w: CELL.w * COLUMNS, h: CELL.h * VIEWS.length } as const;
export const PALETTE_SIZE = 256;

/** 발이 땅에 있는 몫 */
const WALK_STANCE = 0.62;
const RUN_STANCE = 0.36;

/** 뛰는 자세. 두 발이 모두 뜨는 순간이 있다 */
function run(body: Body, c: number): void {
  const p = body.pose;
  const b = body.dims.hipV / 0.487;
  const half = (RUN_CYCLE * RUN_STANCE) / 2;
  body.set('free');
  for (const i of [0, 1]) {
    const q = (c + i * 0.5) % 1;
    if (q < RUN_STANCE) {
      p.feet[2 * i] = half * (1 - (2 * q) / RUN_STANCE);
      p.feet[2 * i + 1] = 0;
    } else {
      const u = (q - RUN_STANCE) / (1 - RUN_STANCE);
      p.feet[2 * i] = half * (2 * u * u * (3 - 2 * u) - 1);
      p.feet[2 * i + 1] = Math.sin(Math.PI * u ** 0.75) * 0.22 * b;
    }
    // 팔꿈치를 굽히고 팔은 같은 쪽 다리와 반대로
    const a = Math.cos((c + i * 0.5) * Math.PI * 2);
    p.hands[2 * i] = (0.2 - 0.2 * a) * b;
    p.hands[2 * i + 1] = (0.6 - 0.07 * a) * b;
    p.handsZ[i] = (i ? -1 : 1) * 0.15 * b;
  }
  p.bow = 0.2;
  // 몸을 숙여도 앞을 본다
  p.nod = -0.12;
  p.bob = Math.round(0.03 * b * Math.abs(Math.sin(c * Math.PI * 2)));
  p.crouch = 0.02 * b;
}

function pose(body: Body, column: number, stance: Outfit['stance']): void {
  const p = body.pose;
  p.bow = p.bob = p.crouch = p.breath = p.shift = p.nod = 0;
  p.feet.fill(Number.NaN);
  const { walk, run: running } = CLIPS;
  if (column < walk.start) {
    body.set('stand');
    if (stance) body.set(stance, 1);
    // 한쪽 다리에 무게를 싣는다
    p.shift = 1;
    p.breath = column === 1 || column === 2 ? 1 : 0;
    body.drape?.still();
  } else if (column < running.start) {
    const c = (column - walk.start) / walk.frames;
    body.set('walk', c);
    p.halfStride = (WALK_CYCLE * WALK_STANCE) / 2;
    body.drape?.steady(0.9, 0);
  } else {
    const c = (column - running.start) / running.frames;
    run(body, c);
    p.stride = c;
    body.drape?.steady(2.2, 0);
  }
}

type Slot = 'skin' | 'hair' | 'top' | 'legs' | 'accent' | 'shoes';

/** 빛나는 줄은 포인트 색의 밝은 단계다 */
const TRIM = 4;

/** 눈은 피부와 머리 색에 묻히지 않게 늘 어둡다 */
const EYE = 0x120e1a;

/** 몸통 위의 선. u 앞, v 위, z 옆. 모두 키에 대한 비율이다 */
const bar = (
  fig: Figure,
  J: Joints,
  part: 'seam' | 'strap' | 'lens',
  u: number,
  v0: number,
  z0: number,
  v1: number,
  z1: number,
): void => {
  const H = J.H;
  // 앞으로 숙인 만큼 위쪽이 따라간다
  const at = (v: number): number => u * H + J.chestU * Math.min(1, Math.max(0, (v - 0.4) / 0.2));
  fig.capsuleZ(at(v0), v0 * H, z0 * H, at(v1), v1 * H, z1 * H, 0.5, 0.5, fig.part[part]);
};

type Detail = (fig: Figure, J: Joints, layer: string) => void;
const DETAILS: Record<NonNullable<Outfit['detail']>, Detail> = {
  apron(fig, J, layer) {
    if (layer !== 'body') return;
    if (fig.front > 0.3) {
      // 주머니
      bar(fig, J, 'seam', 0.08, 0.4, -0.05, 0.4, 0.05);
      bar(fig, J, 'seam', 0.08, 0.4, -0.05, 0.34, -0.05);
      bar(fig, J, 'seam', 0.08, 0.4, 0.05, 0.34, 0.05);
      bar(fig, J, 'seam', 0.08, 0.34, -0.05, 0.34, 0.05);
    } else if (fig.front < -0.3) {
      // 등에서 엇갈린 끈과 허리의 매듭
      bar(fig, J, 'strap', -0.06, 0.68, -0.07, 0.49, 0.06);
      bar(fig, J, 'strap', -0.06, 0.68, 0.07, 0.49, -0.06);
      bar(fig, J, 'strap', -0.06, 0.48, -0.09, 0.48, 0.09);
      // 큰 매듭과 늘어진 끈
      const knot = -0.07 * J.H;
      fig.capsuleZ(knot, 0.49 * J.H, -0.03 * J.H, knot, 0.49 * J.H, 0.03 * J.H, 1.5, 1.5, fig.part.strap);
      bar(fig, J, 'strap', -0.07, 0.48, 0.02, 0.35, 0.045);
      bar(fig, J, 'strap', -0.07, 0.48, -0.02, 0.37, -0.045);
    }
    // 허리 옆으로 나온 공구 주머니
    const hip = 0.115 * J.H;
    fig.capsuleZ(0, 0.46 * J.H, hip, 0, 0.39 * J.H, hip, 2.2, 2.6, fig.part.strap);
    bar(fig, J, 'lens', 0, 0.52, 0.12, 0.49, 0.12);
  },
  goggles(fig, J, layer) {
    if (layer !== 'head' || fig.front < -0.3) return;
    const [u, v] = [J.headU + 0.07 * J.H, J.headV + 0.045 * J.H];
    fig.capsuleZ(u, v, -0.06 * J.H, u, v, 0.06 * J.H, 1, 1, fig.part.strap);
    for (const z of [-0.035, 0.035]) fig.capsuleZ(u, v, z * J.H, u, v, z * J.H, 1, 1, fig.part.lens);
  },
  pleats(fig, J, layer) {
    if (layer !== 'body') return;
    const side = fig.front > 0 ? 0.07 : -0.07;
    for (const z of [-0.045, 0.005, 0.05]) bar(fig, J, 'seam', side, 0.38, z, 0.23, z * 1.25);
  },
};

function dress(look: Look, ramp: (slot: Slot) => readonly number[]): Body {
  const outfit = OUTFITS[look.outfit];
  if (!outfit) throw new Error(`없는 옷: ${look.outfit}`);
  const colors: Record<string, readonly number[]> = {};
  for (const slot of ['skin', 'top', 'legs', 'shoes', 'hair'] as const) colors[slot] = ramp(slot);
  for (const [part, slot] of Object.entries(outfit.wears)) colors[part] = ramp(slot);
  // 코트 자락은 소매보다 한 단계 어둡다. 같은 색이어도 팔의 윤곽이 남는다
  const [deep, dark, body, light] = colors.coat ?? [];
  if (deep !== undefined && dark !== undefined && body !== undefined && light !== undefined)
    colors.coat = [deep, deep, dark, body, light];
  // 넓고 평평한 천은 명암 띠를 줄인다. 주름과 주머니가 짜임을 맡는다
  for (const part of ['over', 'skirt']) {
    const [, dark, body, light] = colors[part] ?? [];
    if (dark !== undefined && body !== undefined && light !== undefined)
      colors[part] = [dark, dark, body, body, light];
  }
  const { beard, ...hair } = HAIRS[look.hair] ?? {};

  const { size, ...build } = BUILDS[look.build] ?? { size: HEIGHT };
  const row: Record<string, unknown> = {
    head: 0.2,
    face: { eye: EYE },
    ...build,
    ...hair,
    ...outfit.row,
  };
  if (outfit.hidesHair) row.hairLen = 0;
  if (outfit.glow) row.drape = { ...(row.drape as object), trim: ramp('accent')[TRIM] };
  return createBody({
    // 옆모습에서 얼굴을 이쪽으로 돌리는 각도. 두건은 더 돌려야 얼굴이 나온다
    built: onTwo({ drawn: 'solid', show: outfit.hidesHair ? 34 : 10 }),
    row,
    size,
    colors,
    parts: {
      ink: { ramp: [EYE], flat: true },
      seam: { ramp: [ramp('accent')[0] ?? 0], flat: true },
      strap: { ramp: [ramp('accent')[2] ?? 0], flat: true },
      beard: { ramp: [ramp('hair')[1] ?? 0], flat: true },
      lens: { ramp: [ramp('accent')[4] ?? 0], flat: true },
    },
    add(fig, J, layer) {
      if (outfit.detail) DETAILS[outfit.detail](fig, J, layer);
      // 뒤통수에는 그리지 않는다
      if (beard && layer === 'head' && fig.front > -0.3) {
        const [u, v] = [J.headU + 0.05 * J.H, J.headV - 0.078 * J.H];
        fig.capsuleZ(u, v, -0.03 * J.H, u, v, 0.03 * J.H, 1, 1, fig.part.beard);
      }
    },
    // 위에서만: 좌우를 뒤집어도 명암이 같고, 어느 쪽 네온과도 다투지 않는다
    light: [0, -1],
  });
}

const paint = (look: Look): Body => {
  const [skin, hair, top, legs, accent] = look.colors;
  const picks = { skin, hair, top, legs, accent };
  return dress(look, (slot) => {
    const found = slot === 'shoes' ? COLORS.shoes : COLORS[slot][picks[slot]];
    if (!found) throw new Error(`없는 색: ${slot}`);
    return found;
  });
};

/** 재단이 같으면 시트를 함께 쓴다. 색은 팔레트가 정한다 */
export const cutOf = (look: Look): string => `${look.build}-${look.hair}-${look.outfit}`;

/** G의 비트. 0..3: 노멀 방향(0..8, 4가 정면, 아래가 +), 4: 윤곽의 바깥 1텍셀, 5..7: 발광 세기 */
export const RIM_BIT = 16;
export const GLOW_SHIFT = 5;

/** 굽는 결과가 바뀌면 올린다. 브라우저에 남은 옛 시트를 버린다 */
export const BAKE_VERSION = 2;

/** R = 색 번호(0은 빈 칸), G = 노멀 방향 + 윤곽 + 발광 */
export function bakeSheet(look: Look): Uint8Array<ArrayBuffer> {
  const sheet = new Uint8Array(SHEET.w * SHEET.h * 2);
  // 칸마다 다른 표식색으로 칠한다. 고른 색이 우연히 같아도 번호가 섞이지 않는다
  const made = new Map<Slot, readonly number[]>();
  const mark = (slot: Slot): readonly number[] => {
    const known = made.get(slot);
    if (known) return known;
    const ramp = Array.from({ length: 5 }, (_, i) => 0x202020 * (i + 1) + made.size + 1);
    made.set(slot, ramp);
    return ramp;
  };
  const body = dress(look, mark);
  const { colors } = body.fig;
  const { part, step: tone, names } = partsOf(body);
  const glow = OUTFITS[look.outfit]?.glow ?? 0;
  const face = Array.from(part, (i) => names[i] === 'head');
  const slim = Array.from(part, (i) => /^(head|hand)/.test(names[i] ?? ''));

  VIEWS.forEach(({ yaw }, row) => {
    for (let column = 0; column < COLUMNS; column++) {
      pose(body, column, OUTFITS[look.outfit]?.stance);
      body.pose.yaw = yaw;
      body.build();
      const stamp = stampFigure(body, { round: 4 });
      const at = (x: number, y: number): number => ((row * CELL.h + y) * SHEET.w + column * CELL.w + x) * 2;
      for (let k = 0; k < stamp.n; k++) {
        const key = stamp.key[k] ?? 0;
        if (key >= colors.length) throw new Error('몸에 없는 색이 얼굴에 쓰였다');
        const nrm = stamp.nrm[k] ?? 0;
        const step = (v: number): number => (v > 160 ? 2 : v < 96 ? 0 : 1);
        const bits =
          step(nrm >> 8) * 3 + step(nrm & 255) + (names[part[key] ?? 0] === 'trim' ? glow << GLOW_SHIFT : 0);
        const x0 = (stamp.x[k] ?? 0) + CELL.w / 2;
        const y0 = (stamp.y[k] ?? 0) + CELL.h - CELL.foot - 1;
        for (let y = y0; y < y0 + (stamp.h[k] ?? 0); y++) {
          for (let x = x0; x < x0 + (stamp.w[k] ?? 0); x++) {
            // 가장자리 한 줄은 비워 둔다: 이웃 칸이 비치지 않고 윤곽을 잴 수 있다
            if (x < 1 || y < 1 || x >= CELL.w - 1 || y >= CELL.h - 1) throw new Error('인물이 칸을 벗어났다');
            sheet[at(x, y)] = key;
            sheet[at(x, y) + 1] = bits;
          }
        }
      }
      const empty = (x: number, y: number): number => Number(!sheet[at(x, y)]);
      const around = (x: number, y: number): number =>
        empty(x - 1, y) + empty(x + 1, y) + empty(x, y - 1) + empty(x, y + 1);

      // 홀로 튀어나온 텍셀을 지운다. 코와 손가락은 남긴다
      for (let y = 1; y < CELL.h - 1; y++)
        for (let x = 1; x < CELL.w - 1; x++) {
          const i = at(x, y);
          const key = sheet[i];
          if (key && !slim[key] && around(x, y) > 2) sheet[i] = sheet[i + 1] = 0;
        }
      for (let y = 1; y < CELL.h - 1; y++) {
        for (let x = 1; x < CELL.w - 1; x++) {
          const key = sheet[at(x, y)] ?? 0;
          if (!key) continue;
          // 얼굴은 한 면이다. 조각난 노멀은 뺨과 턱을 얼룩으로 만든다
          if (face[key]) sheet[at(x, y) + 1] = 4;
          // 접힌 선(같은 부위에서 더 어두운 이웃) 쪽으로 면이 기운다
          const bits = sheet[at(x, y) + 1] ?? 0;
          if ((bits & 15) % 3 === 1) {
            const fold = (dx: number): boolean => {
              const other = sheet[at(x + dx, y)] ?? 0;
              return part[other] === part[key] && (tone[other] ?? 0) < (tone[key] ?? 0);
            };
            const lean = Number(fold(1) || fold(2)) - Number(fold(-1) || fold(-2));
            sheet[at(x, y) + 1] = bits + lean;
          }
          if (around(x, y) > 0) {
            // 윤곽의 방향은 빈 쪽이다. 림라이트가 끊기지 않고 이어진다
            const nx = empty(x + 1, y) - empty(x - 1, y);
            const ny = empty(x, y + 1) - empty(x, y - 1);
            const way = nx || ny ? (ny + 1) * 3 + nx + 1 : bits & 15;
            // 다리 사이처럼 좁은 틈은 윤곽이 아니다: 빛이 들면 자글거리는 줄이 된다
            const open = nx === 0 || [2, 3, 4, 5, 6].every((d) => empty(x + nx * d, y));
            sheet[at(x, y) + 1] = (bits & ~15) | way | (open ? RIM_BIT : 0);
          }
        }
      }
      trimRim(sheet, at);
    }
  });
  return sheet;
}

/** 짧게 끊긴 윤곽은 빛을 받지 않는다. 가는 다리에서 점선으로 깜빡인다 */
const SHORT_RIM = 6;
function trimRim(sheet: Uint8Array, at: (x: number, y: number) => number): void {
  const seen = new Set<number>();
  const rim = (x: number, y: number): boolean => Boolean((sheet[at(x, y) + 1] ?? 0) & RIM_BIT);
  for (let y = 1; y < CELL.h - 1; y++)
    for (let x = 1; x < CELL.w - 1; x++) {
      if (!rim(x, y) || seen.has(at(x, y))) continue;
      const run: (readonly [number, number])[] = [[x, y]];
      seen.add(at(x, y));
      for (const [cx, cy] of run)
        for (let ny = cy - 1; ny <= cy + 1; ny++)
          for (let nx = cx - 1; nx <= cx + 1; nx++)
            if (rim(nx, ny) && !seen.has(at(nx, ny))) {
              seen.add(at(nx, ny));
              run.push([nx, ny]);
            }
      if (run.length < SHORT_RIM)
        for (const [cx, cy] of run) sheet[at(cx, cy) + 1] = (sheet[at(cx, cy) + 1] ?? 0) & ~RIM_BIT;
    }
}

/** 번호마다 어느 부위의 몇 번째 단계인지 */
function partsOf({ fig }: Body): { part: Uint8Array; step: Uint8Array; names: string[] } {
  const part = new Uint8Array(PALETTE_SIZE);
  const step = new Uint8Array(PALETTE_SIZE);
  const names = ['', ...Object.keys(fig.part)];
  names.forEach((name, i) => {
    const id = fig.part[name];
    if (id === undefined) return;
    const first = fig.info.key0[id] ?? 0;
    for (let k = 0; k < (fig.info.steps[id] ?? 0); k++) {
      part[first + k] = i;
      step[first + k] = k;
    }
  });
  return { part, step, names };
}

/** 매끈할수록 작다. 없는 부위는 마른 천 */
const ROUGHNESS: Readonly<Record<string, number>> = {
  head: 0.6,
  hair: 0.5,
  over: 0.45,
  strap: 0.45,
  lens: 0.2,
};
const CLOTH = 0.95;

/** 색 번호 → RGB와 거칠기(A) */
export function bakePalette(look: Look): Uint8Array<ArrayBuffer> {
  const body = paint(look);
  const { colors } = body.fig;
  const { part, names } = partsOf(body);
  const coat = OUTFITS[look.outfit]?.slick ?? CLOTH;
  const row = new Uint8Array(PALETTE_SIZE * 4);
  for (let i = 1; i < colors.length; i++) {
    const c = colors[i] ?? 0;
    const name = names[part[i] ?? 0] ?? '';
    const rough = /^(drape|trim)/.test(name) ? coat : (ROUGHNESS[name] ?? CLOTH);
    row.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, Math.round(rough * 255)], i * 4);
  }
  return row;
}

/** 화면에서 본 방향(라디안: 0 오른쪽, π/2 보는 사람 쪽)을 시트의 줄과 좌우 반전으로 */
export function facing(heading: number): { view: number; mirror: boolean } {
  const eighth = ((Math.round(heading / (Math.PI / 4)) % 8) + 8) % 8;
  // 오른쪽, 앞오른쪽, 앞, 앞왼쪽, 왼쪽, 뒤왼쪽, 뒤, 뒤오른쪽
  const view = [2, 1, 0, 1, 2, 3, 4, 3][eighth] ?? 0;
  return { view, mirror: eighth >= 3 && eighth <= 5 };
}

/** 동작의 phase(0..1에서 되풀이) → 시트의 열 */
export function columnOf(clip: Clip, phase: number): number {
  const { start, frames } = CLIPS[clip];
  return start + (Math.floor((phase - Math.floor(phase)) * frames) % frames);
}
