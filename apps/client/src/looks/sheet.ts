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

/** 3.3m/s로 걸어도 종종걸음이 되지 않는 보폭 */
const WALK_CYCLE = HEIGHT;
const RUN_CYCLE = 1.5 * HEIGHT;

/** 시트의 열. cycle은 한 바퀴에 나아가는 텍셀 수: 이만큼 움직일 때 한 바퀴 돌리면 발이 미끄러지지 않는다 */
export const CLIPS = {
  idle: { start: 0, frames: 4, cycle: 0 },
  walk: { start: 4, frames: 8, cycle: WALK_CYCLE },
  run: { start: 12, frames: 8, cycle: RUN_CYCLE },
  // 숨만 쉰다. 누운 사람은 어느 줄에서나 옆모습이다
  sit: { start: 20, frames: 2, cycle: 0 },
  lie: { start: 22, frames: 2, cycle: 0 },
  lean: { start: 24, frames: 2, cycle: 0 },
  recline: { start: 26, frames: 2, cycle: 0 },
} as const;
export type Clip = keyof typeof CLIPS;

const COLUMNS = 28;
/** 제자리에서 숨 쉬는 박자, 초 */
export const BREATH = 3.6;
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

/** 쉬는 자세: 무릎에 손을 얹고 앉기, 눕기, 발목을 꼬고 기대기, 머리 뒤로 손을 받치고 젖혀 앉기 */
function rest(body: Body, column: number): void {
  const p = body.pose;
  const b = body.dims.hipV / 0.487;
  const { lie, lean, recline } = CLIPS;
  if (column < lie.start) {
    body.set('sit');
    // 손은 허벅지 안쪽에 둔다. 나란히 앉은 사람과 손이 닿지 않는다
    body.set({ near: [-0.24, -0.02, 0.18], far: [-0.24, -0.02, 0.18], lap: true, legs: 'sit' }, 1);
    p.seat = 0.225 * b;
    p.nod = 0.06;
    p.feetZ.set([0.1 * b, -0.1 * b]);
  } else if (column < lean.start) {
    body.set('stand');
    body.set({ near: [0.1, -0.75, -0.2], far: [0.1, -0.75, -0.2] }, 1);
    p.blink = 1;
  } else if (column < recline.start) {
    body.set('free');
    body.set('pockets', 1);
    p.bow = -0.32;
    p.crouch = 0.03 * b;
    p.shift = 2;
    p.nod = 0.1;
    // 한 발은 바닥에, 다른 발은 그 앞으로 꼬아 발끝으로 짚는다
    p.feet.set([0.17 * b, 0, 0.25 * b, 1]);
    p.feetZ.set([-0.03 * b, 0.07 * b]);
  } else {
    body.set('sit');
    // 한 손은 머리 뒤에, 한 손은 배 위에. 좌우가 달라야 늘어진 몸이다
    body.set({ near: [-0.2, -0.08, 0.3], far: [0.3, -0.36, -0.52] }, 1);
    p.headYaw = 0.5;
    p.seat = 0.19 * b;
    p.bow = -0.3;
    p.nod = 0.16;
    p.blink = 1;
    p.feet.set([0.42 * b, 0, 0.36 * b, 0]);
    p.feetZ.set([0.11 * b, -0.09 * b]);
  }
  p.breath = column % 2;
}

function pose(body: Body, column: number, stance: Outfit['stance']): void {
  const p = body.pose;
  p.bow = p.bob = p.crouch = p.breath = p.shift = p.nod = p.blink = p.headYaw = 0;
  p.feet.fill(Number.NaN);
  p.feetZ.fill(Number.NaN);
  p.seat = Number.NaN;
  const { walk, run: running, sit } = CLIPS;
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
  } else if (column >= sit.start) {
    rest(body, column);
    body.drape?.still();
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

/** 담요 */
const WOOL = [0x1c2c40, 0x2c4c5c, 0x447078, 0x6c9890, 0xa0c0a8] as const;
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

function dress(
  look: Look,
  ramp: (slot: Slot) => readonly number[],
  from: readonly [number, number] = [0, -1],
  seated?: 'sit' | 'recline' | 'lean',
): Body {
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
  // 앉으면 자락이 앉은 자리에서 멈춘다. length는 밑단의 높이다
  const drape = outfit.row.drape as
    | { length: number; width: number; open: number; sleeves?: number }
    | undefined;
  // 기대면 망토는 벽과 등 사이에 눌린다: 앞을 열어 몸의 기울기를 보인다
  if (seated === 'lean' && drape)
    row.drape = { ...drape, width: drape.width * 0.62, ...(drape.open > 0 && { open: 0.5 }) };
  else if (seated && drape)
    row.drape = { ...drape, length: Math.max(0.42, drape.length + 0.05), width: drape.width * 0.68 };
  // 젖혀 앉으면 망토는 등 뒤로 넘어간다. 앞을 덮으면 팔과 의자가 한 덩어리로 묻힌다
  if (seated === 'recline' && drape && row.drape && outfit.row.drape && drape.open > 0)
    row.drape = { ...(row.drape as object), open: 0.5, width: drape.width * 0.6, length: 0.6 };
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
      knee: { ramp: [ramp('legs')[3] ?? 0], flat: true },
      // 양털 담요는 누구의 것이나 같은 색이다. 옷과 섞여 보이지 않는다
      quilt: { ramp: WOOL, flat: true },
      band: { ramp: ramp('accent'), flat: true },
      beard: { ramp: [ramp('hair')[1] ?? 0], flat: true },
      lens: { ramp: [ramp('accent')[4] ?? 0], flat: true },
    },
    add(fig, J, layer) {
      // 앉은 사람의 무릎 윗면. 정면에서는 허벅지가 겹쳐 보이지 않으므로 이것이 앉은 것을 말한다
      if (seated && seated !== 'lean' && layer === 'front' && fig.front > 0.3)
        for (const side of [-1, 1]) {
          const [v, z] = [J.hipV + 0.6, side * 0.075 * J.H];
          fig.capsuleZ(0.18 * J.H, v, z, 0.24 * J.H, v, z, 0.7, 1.1, fig.part.knee);
        }
      if (outfit.detail) DETAILS[outfit.detail](fig, J, layer);
      // 뒤통수에는 그리지 않는다
      if (beard && layer === 'head' && fig.front > -0.3) {
        const [u, v] = [J.headU + 0.05 * J.H, J.headV - 0.078 * J.H];
        fig.capsuleZ(u, v, -0.03 * J.H, u, v, 0.03 * J.H, 1, 1, fig.part.beard);
      }
    },
    // 위에서만: 좌우를 뒤집어도 명암이 같고, 어느 쪽 네온과도 다투지 않는다
    light: from,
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
export const BAKE_VERSION = 4;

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
  const upright = dress(look, mark);
  // 누운 그림은 선 옆모습을 눕힌 것이다. 눕히면 배 쪽이 위가 되므로 빛도 그쪽에서 온다
  const flat = dress(look, mark, [1, 0]);
  const seated = dress(look, mark, undefined, 'sit');
  const reclined = dress(look, mark, undefined, 'recline');
  const leaning = dress(look, mark, undefined, 'lean');
  const { colors } = upright.fig;
  const { part, step: tone, names } = partsOf(upright);
  const glow = OUTFITS[look.outfit]?.glow ?? 0;
  const face = Array.from(part, (i) => names[i] === 'head');
  const first = (name: string): number => upright.fig.info.key0[upright.fig.part[name] ?? 0] ?? 0;
  const lid = first('head');
  const limb = Array.from(part, (i) => /^(leg|shin|thigh|shoe|foot)/.test(names[i] ?? ''));
  const slim = Array.from(part, (i) => /^(head|hand)/.test(names[i] ?? ''));

  VIEWS.forEach(({ yaw }, row) => {
    for (let column = 0; column < COLUMNS; column++) {
      const lying = column >= CLIPS.lie.start && column < CLIPS.lean.start;
      const sitting = column >= CLIPS.sit.start && column < CLIPS.lie.start;
      const body = lying
        ? flat
        : column >= CLIPS.recline.start
          ? reclined
          : sitting
            ? seated
            : column >= CLIPS.lean.start
              ? leaning
              : upright;
      pose(body, column, OUTFITS[look.outfit]?.stance);
      body.pose.yaw = lying ? 0 : yaw;
      body.build();
      const stamp = stampFigure(body, { round: 4 });
      const at = (x: number, y: number): number => ((row * CELL.h + y) * SHEET.w + column * CELL.w + x) * 2;
      for (let k = 0; k < stamp.n; k++) {
        const drawn = stamp.key[k] ?? 0;
        // 감은 눈은 옆으로 누우면 한 점만 남는다. 먹 대신 그늘진 살색이어야 뜬 눈으로 보이지 않는다
        const key = lying && names[part[drawn] ?? 0] === 'ink' ? lid : drawn;
        if (key >= colors.length) throw new Error('몸에 없는 색이 얼굴에 쓰였다');
        const nrm = stamp.nrm[k] ?? 0;
        const step = (v: number): number => (v > 160 ? 2 : v < 96 ? 0 : 1);
        const [across, down] = [step(nrm & 255), step(nrm >> 8)];
        const bits =
          (lying ? (2 - across) * 3 + down : down * 3 + across) +
          (names[part[key] ?? 0] === 'trim' ? glow << GLOW_SHIFT : 0);
        const [sx, sy, sw, sh] = [stamp.x[k] ?? 0, stamp.y[k] ?? 0, stamp.w[k] ?? 0, stamp.h[k] ?? 0];
        // 누우면 머리가 왼쪽, 배가 위다
        const [left, top, w, h] = lying ? [sy + HEIGHT / 2 + 2, -sx - sw - BACK, sh, sw] : [sx, sy, sw, sh];
        const x0 = left + CELL.w / 2;
        const y0 = top + CELL.h - CELL.foot - 1;
        for (let y = y0; y < y0 + h; y++) {
          for (let x = x0; x < x0 + w; x++) {
            // 쉬는 사람 밑으로 처진 자락은 앉거나 누운 자리에 묻힌다
            if (column >= CLIPS.sit.start && y >= CELL.h - CELL.foot) continue;
            // 가장자리 한 줄은 비워 둔다: 이웃 칸이 비치지 않고 윤곽을 잴 수 있다
            if (x < 1 || y < 1 || x >= CELL.w - 1 || y >= CELL.h - 1) throw new Error('인물이 칸을 벗어났다');
            sheet[at(x, y)] = key;
            sheet[at(x, y) + 1] = bits;
          }
        }
      }
      const put = (x: number, y: number, key: number, bits: number): void => {
        sheet[at(x, y)] = key;
        sheet[at(x, y) + 1] = bits;
      };
      if (lying) cover(column % 2, first('quilt'), first('band'), put);
      // 정면으로 젖혀 누우면 다리가 짧게 겹친다. 무릎 담요가 몸의 기울기를 대신 말한다
      if (column >= CLIPS.recline.start && row === 0) rug(first('quilt'), first('band'), put);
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
            // 앉거나 기댄 종아리도 가늘고 사이가 떠 있다. 양쪽에 빛이 들면 뼈처럼 보인다
            // 앉은 자리 아래의 자락과 무릎 담요도 마찬가지다
            const seatedRow = column >= CLIPS.sit.start && column < CLIPS.lean.start && !lying;
            const low = (seatedRow || column >= CLIPS.recline.start) && y > CELL.h - CELL.foot - 20;
            const bare = low || ((seatedRow || column >= CLIPS.recline.start) && limb[key]);
            const open = !bare && (nx === 0 || [2, 3, 4, 5, 6].every((d) => empty(x + nx * d, y)));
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

/** 누운 사람의 등에서 몸 가운데까지, 텍셀. 짐과 자락은 자리에 파묻힌다 */
const BACK = 5;

/** 담요의 등성이: 가슴, 배, 무릎, 발끝. 칸의 x와 매트리스에서의 높이 */
const RIDGE = [
  [18, 8],
  [23, 12],
  [30, 12],
  [42, 9],
  [53, 7],
  [57, 9],
  [60, 8],
  [62, 4],
] as const;
/** 누운 사람의 가슴부터 발끝까지 덮는 담요. 옷자락과 다리가 침대 위로 뜨지 않는다. first는 가장 어두운 색의 번호 */
function cover(
  breath: number,
  first: number,
  stripe: number,
  put: (x: number, y: number, key: number, bits: number) => void,
): void {
  const ground = CELL.h - CELL.foot;
  const [start, end]: [number, number] = [RIDGE[0][0], RIDGE[RIDGE.length - 1]?.[0] ?? 0];
  for (let x = start; x <= end; x++) {
    const i = RIDGE.findIndex(([to]) => to >= x);
    const [a, b] = [RIDGE[Math.max(0, i - 1)] ?? RIDGE[0], RIDGE[i] ?? RIDGE[0]];
    const f = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
    const high = Math.round(a[1] + (b[1] - a[1]) * f) + (x < 40 ? breath : 0);
    for (let y = 1; y < CELL.h - 1; y++) {
      const down = y - (ground - high);
      if (down < 0) {
        put(x, y, 0, 0);
        continue;
      }
      // 접어 넘긴 깃, 발치의 색 띠, 몸 옆으로 돌아가는 그늘, 매트리스에 닿는 줄, 큰 주름 둘
      const hem = x < start + 4;
      const band = (x >= 25 && x <= 27) || x === 29;
      const deep = down / high;
      const base = y >= ground - 1 ? 0 : down < 2 ? 3 : deep < 0.6 ? 2 : 1;
      const fold = down > 1 && (Math.abs(x - 41 - down * 0.8) < 0.6 || Math.abs(x - 31 + down * 0.5) < 0.6);
      const step = Math.max(0, base - Number(fold));
      put(x, y, hem ? stripe + Math.min(4, step + 1) : (band ? stripe : first) + step, down < 2 ? 1 : 4);
    }
  }
}

/** 젖혀 누운 사람의 배부터 정강이까지 덮는 담요, 정면. 무릎이 솟고 발치로 갈수록 넓게 흘러내린다 */
function rug(
  first: number,
  stripe: number,
  put: (x: number, y: number, key: number, bits: number) => void,
): void {
  const [middle, ground] = [CELL.w / 2, CELL.h - CELL.foot];
  const [top, end] = [ground - 17, ground - 3];
  for (let y = top; y <= end; y++) {
    // 배에서 좁고 무릎에서 벌어졌다가 정강이를 따라 다시 모인다
    const f = (y - top) / (end - top);
    const half = Math.round(6 + 3.4 * Math.sin(Math.PI * Math.min(1, f * 0.85 + 0.08)));
    for (let x = middle - half; x <= middle + half; x++) {
      // 두 무릎을 잇는 한 장이고, 밑단은 비스듬히 흘러내린다
      const across = (x - middle + half) / (2 * half);
      const hang = end - 3 + Math.round(across * 3);
      if (y > hang) continue;
      const side = Math.abs(x - middle);
      const crown = ground - 12 + Math.round((side - 4) ** 2 / 8);
      // 허벅지 윗면은 한 면으로 밝고, 무릎에서 꺾여 정강이가 그늘진다
      const knee = side < half && y > top && y <= crown;
      const fold = Math.abs(x - middle + 2 - (y - crown) * 0.6) < 0.6 && y > crown;
      const step = knee ? 3 : fold || y > crown + 6 || side === half ? 1 : 2;
      const hem = y === top;
      const band = y === hang - 1 || y === hang - 3;
      put(x, y, (hem || band ? stripe : first) + (hem ? 3 : step), knee ? 1 : 4);
    }
  }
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
