/** 캠핑카의 안: 뒷벽, 바닥, 양 끝, 잘린 단면 */
import { BACK_WINDOWS, CAMPER, insideCamper, ROOM } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';
import { side, within } from './body.bake.ts';

const BODY = 4;
const [W, H] = CAMPER.size;
const f = createField(512, 256, 47);
const { x: LEFT, floor: FLOOR, cell: CELL, columns: COLUMNS } = ROOM;
const RIGHT = LEFT + CELL * COLUMNS;
/** 침대칸 바닥 */
const LOFT = 72;

const planks = (along: number, across: number, wide: number, salt: number): Texel => {
  const id = Math.floor(across / wide);
  if (across % wide === 0) return { ramp: R.wood, step: 1, height: -3, rough: 0.95 };
  const tone = f.hash(id, 0, salt);
  const grain = f.hash(Math.floor((along + id * 13) / 11), across, salt + 1);
  return {
    ramp: R.wood,
    step: BODY + (tone > 0.66 ? 1 : tone < 0.25 ? -1 : 0) + (grain > 0.84 ? -1 : 0),
    rough: 0.7,
  };
};

const drop = (u: number): number => Math.round(5 * Math.sin((Math.PI * ((u - 14) % 54)) / 54));
/** 벽을 따라 늘어뜨린 꼬마전구 */
function fairy(u: number, y: number): Texel | null {
  if (u < 14 || u > 176) return null;
  const line = 97 - drop(u);
  const nth = Math.floor((u - 14) / 9);
  const [bx, by] = [(u - 14) % 9, line - y];
  if (bx >= 4 && bx <= 5 && by >= 1 && by <= 2) {
    const cool = nth % 4 === 1;
    return cool
      ? { ramp: R.sun, step: 7, rough: 0.3, glow: 0.7 }
      : { ramp: R.lit, step: 8, rough: 0.3, glow: 0.95 };
  }
  return y === line ? { ramp: R.frame, step: 1, height: 2, rough: 0.8 } : null;
}

/** 꼬마전구가 벽지에 던지는 빛. 세 단계로 끊는다. 점광원으로 켜기에는 작고 많다 */
function halo(u: number, y: number): { glow?: number } {
  let near = 99;
  for (let i = 0; i < 18; i++) {
    const bx = 14 + i * 9 + 5;
    near = Math.min(near, Math.hypot(u - bx + 0.5, y - 96 + drop(bx)));
  }
  const ring = Math.floor(near / 3.2);
  return ring > 2 ? {} : { glow: [0.3, 0.17, 0.08][ring] ?? 0 };
}

/** 벽에 붙인 것: 엽서, 선반과 그릇 */
function pinned(u: number, y: number): Texel | null {
  const cards = [
    { x: 158, y: 84, ramp: R.signNavy },
    { x: 168, y: 82, ramp: R.tarpRed },
    { x: 176, y: 86, ramp: R.leaf },
  ];
  for (const { x, y: low, ramp } of cards) {
    const edge = within({ x, y: low, w: 9, h: 7 }, u, y, 0);
    if (edge === 0) return { ramp: R.tarpCream, step: 7, height: 1, rough: 0.8 };
    if (edge > 0) return { ramp, step: y - low > 3 ? 6 : 3, height: 1, rough: 0.6 };
  }
  // 부엌 창 위의 선반
  if (u >= 106 && u <= 154) {
    if (y >= 81 && y <= 82) return { ramp: R.wood, step: y === 82 ? 7 : 3, height: 5, rough: 0.7 };
    const [sx, up] = [u - 108, y - 83];
    const slot = Math.floor(sx / 9);
    const lx = sx % 9;
    if (up >= 0 && up < 6 && lx >= 1 && lx <= 6 && sx >= 0 && slot < 5) {
      const ramps = [R.tile, R.sun, R.tarpCream, R.paint, R.tarpRed];
      const handle = lx === 6 && up > 0 && up < 4;
      if (lx < 6 || handle)
        return { ramp: ramps[slot] ?? R.tile, step: up === 5 ? 7 : lx === 1 ? 3 : 5, height: 4, rough: 0.35 };
    }
  }
  return null;
}

function opening(u: number, y: number): Texel | null | undefined {
  for (const [name, area] of Object.entries(BACK_WINDOWS)) {
    const edge = within(area, u, y, 3);
    // 창턱
    if (name !== 'cab' && y >= area.y - 5 && y < area.y - 2 && u >= area.x - 4 && u < area.x + area.w + 4)
      return { ramp: R.wood, step: y === area.y - 3 ? 7 : 4, height: 5, rough: 0.7 };
    if (edge < -2) {
      const rod = name !== 'cab' && name !== 'kitchen';
      if (rod && y === area.y + area.h + 3 && u >= area.x - 7 && u < area.x + area.w + 7)
        return { ramp: R.zinc, step: 6, height: 5, rough: 0.3 };
    }
    if (name === 'kitchen' && edge >= -2 && y >= area.y + area.h - 4)
      return {
        ramp: R.sun,
        step: y === area.y + area.h - 4 ? 3 : (u >> 2) % 2 ? 6 : 5,
        height: 3,
        rough: 0.9,
      };
    if ((name === 'bed' || name === 'sofa') && y >= area.y - 1 && y < area.y + area.h + 3) {
      // 양쪽으로 묶은 커튼
      const near = Math.min(u - (area.x - 6), area.x + area.w + 5 - u);
      const fall = (area.y + area.h - y) / area.h;
      const wide = 13 - Math.round(5 * Math.sin((Math.PI * Math.min(1, fall / 0.7)) / 2));
      if (near >= 0 && near < wide) {
        const fold = near % 4;
        const tie = Math.abs(fall - 0.7) < 0.05;
        return {
          ramp: name === 'bed' ? R.tarpRed : R.sun,
          step: tie ? 7 : fold === 3 ? 2 : fold === 1 ? 6 : 5,
          height: fold === 3 ? -2 : 3,
          rough: 0.95,
        };
      }
    }
    if (edge < -2) continue;
    if (edge < 0) return { ramp: R.zinc, step: edge === -1 ? 6 : 3, height: 3, rough: 0.35 };
    if (Math.abs(u - area.x - area.w / 2 + 0.5) < 1 && name !== 'cab')
      return { ramp: R.zinc, step: 5, height: 2, rough: 0.35 };
    return null;
  }
  return undefined;
}

/** 옆면과 같은 자리의 뒷벽. 아래는 나무, 위는 물 자국이 밴 벽지 */
function wall(u: number, v: number): Texel | null {
  const y = H - 1 - v;
  if (!insideCamper(u + 0.5, y + 0.5)) return null;
  const hole = opening(u, y);
  if (hole !== undefined) return hole;
  if (u >= RIGHT) {
    // 침대칸과 운전석은 어두운 천으로 둘렀다
    if (y >= LOFT)
      return { ramp: R.signPlum, step: BODY + (u % 14 === 0 ? -2 : y % 12 === 0 ? -1 : 0), rough: 0.95 };
    return { ramp: R.frame, step: BODY + (y % 16 === 0 ? -2 : 0), height: y % 16 === 0 ? -2 : 0, rough: 0.8 };
  }
  const lit = fairy(u, y) ?? pinned(u, y);
  if (lit) return lit;
  // 조리대 뒤의 타일
  if (u >= 104 && u < 164 && y >= 44 && y < 60) {
    const joint = u % 6 === 0 || y % 6 === 0;
    const id = f.hash(Math.floor(u / 6), Math.floor(y / 6), 9);
    if (joint) return { ramp: R.grout, step: 5, height: -2, rough: 0.9 };
    return { ramp: id > 0.8 ? R.paint : R.tile, step: BODY + (id < 0.2 ? 0 : 1), height: 1, rough: 0.3 };
  }
  if (y < 48) {
    if (y >= 46) return { ramp: R.wood, step: y === 47 ? 7 : 3, height: 4, rough: 0.6 };
    return planks(y, u, 9, 20);
  }
  if (y >= 99) return { ramp: R.wood, step: y === 99 ? 2 : 5, height: 3, rough: 0.7 };
  // 벽지: 두 줄 무늬와 천장에서 번진 자국
  const stain = f.patches(u, y, 64, 11) + Math.max(0, y - 80) / 120;
  const stripe = u % 12 < 2;
  return {
    ramp: stripe ? R.sun : R.tarpCream,
    step: stripe ? 5 : BODY + 1 + (stain > 0.66 ? -1 : 0),
    rough: 0.95,
    ...halo(u, y),
  };
}

const RUG = { x: 116, y: 38, w: 76, h: 36 };
/** 바닥. y는 뒷벽에서 앞으로 */
function ground(u: number, y: number): Texel {
  if (u >= RIGHT + 2)
    return { ramp: R.frame, step: y % 6 === 0 ? 2 : 4, height: y % 6 === 0 ? -2 : 1, rough: 0.9 };
  if (u >= RIGHT) return { ramp: R.zinc, step: 5, height: 2, rough: 0.4 };
  const rug = within(RUG, u, y, 0);
  const tassel =
    (u === RUG.x - 1 || u === RUG.x - 2 || u === RUG.x + RUG.w || u === RUG.x + RUG.w + 1) && y % 3 === 0;
  if (tassel && y >= RUG.y && y < RUG.y + RUG.h) return { ramp: R.tarpCream, step: 6, height: 1, rough: 1 };
  if (rug >= 0) {
    const [rx, ry] = [Math.abs(u - RUG.x - RUG.w / 2 + 0.5), Math.abs(y - RUG.y - RUG.h / 2 + 0.5)];
    const diamond = (Math.floor(rx) + Math.floor(ry) * 2) % 24;
    if (rug < 2) return { ramp: R.sun, step: 4, height: 2, rough: 1 };
    if (rug < 4) return { ramp: R.tarpCream, step: 5, height: 2, rough: 1 };
    const ramp = diamond < 3 ? R.sun : diamond >= 11 && diamond < 14 ? R.paint : R.tarpRed;
    return { ramp, step: ramp === R.tarpRed ? 4 : 5, height: 2, rough: 1 };
  }
  // 문 앞은 닳아 밝다
  const worn = Math.hypot((u - 166) / 1.6, y - 92) < 15 + f.patches(u, y, 32, 14) * 10;
  // 널의 끝은 줄마다 어긋난다
  const board = Math.floor(y / 8);
  if ((u + board * 37) % 64 === 0) return { ramp: R.wood, step: 1, height: -3, rough: 0.95 };
  const plank = planks(u, y, 8, 30);
  return { ...plank, step: plank.step + (worn ? 1 : 0), rough: worn ? 0.55 : plank.rough };
}

/** 양 끝 벽의 안쪽. u는 뒷벽에서 앞으로. 앞유리는 뚫려 있다 */
const tailEnd = (u: number, v: number): Texel => {
  const y = H - 1 - v;
  if (y < 48)
    return y >= 46 ? { ramp: R.wood, step: y === 47 ? 7 : 3, height: 4, rough: 0.6 } : planks(y, u, 9, 21);
  return { ramp: u % 12 < 2 ? R.sun : R.tarpCream, step: 5, rough: 0.95 };
};
const noseEnd = (u: number, v: number): Texel | null => {
  const y = H - 1 - v;
  const pane = within({ x: 7, y: 50, w: 86, h: 19 }, u, y, 3);
  if (pane > 0 && Math.abs(u - 49.5) >= 1) return null;
  if (pane >= -1) return { ramp: R.frame, step: 2, height: 2, rough: 0.8 };
  return { ramp: y >= LOFT ? R.signPlum : R.frame, step: BODY, rough: 0.9 };
};

function rim(u: number, y: number): number {
  const { profile } = CAMPER;
  let best = 1e9;
  profile.forEach(([ax, ay], i) => {
    const [bx, by] = profile[(i + 1) % profile.length] ?? [ax, ay];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((u + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(u + 0.5 - ax - dx * t, y + 0.5 - ay - dy * t));
  });
  return best;
}

/** 앞벽을 잘라 낸 자리: 철판, 단열재, 안쪽 널. 바닥 아래와 바퀴 둘레는 겉모습 그대로 남는다 */
function section(u: number, v: number): Texel | null {
  const y = H - 1 - v;
  const skin = side(u, v);
  if (!skin) return null;
  const arch = CAMPER.wheels.some(
    (x) => Math.hypot(u + 0.5 - x, y + 0.5 - CAMPER.wheel.radius) < CAMPER.wheel.arch + 3,
  );
  if (y < FLOOR - 3 || arch) return skin;
  // 바퀴 덮개의 앞판
  if (y >= FLOOR && y < 33 && CAMPER.wheels.some((x) => u >= x - 20 && u < x + 20))
    return y >= 31 ? { ramp: R.wood, step: y === 32 ? 7 : 3, height: 3, rough: 0.6 } : planks(y, u, 8, 40);
  if (y < FLOOR) return { ramp: R.zinc, step: y === FLOOR - 1 ? 7 : 3, height: 2, rough: 0.4 };
  // 지붕 쪽 테두리는 뒷벽의 창을 가로질러 가리고, 바닥 쪽은 마루를 덮으므로 남기지 않는다
  if (y > 93 || (y > 88 && u > 13 && u < 250) || (y < 30 && u > 12 && u < 268)) return null;
  // 겉칠을 한 줄 남겨 밖에서 보던 그 차로 읽히게 한다
  const depth = rim(u, y) - 5;
  if (depth < 0) return skin;
  if (depth < 1) return { ramp: R.zinc, step: 8, rough: 0.5 };
  if (depth < 3) return { ramp: R.tarpCream, step: f.hash(u >> 1, y >> 1, 50) > 0.6 ? 5 : 4, rough: 1 };
  if (depth < 4) return { ramp: R.wood, step: 7, rough: 0.8 };
  return null;
}

const piece = (id: string, size: readonly [number, number], at: (u: number, v: number) => Texel | null) =>
  defineAsset({
    id: `camper/${id}`,
    size,
    maps: { relief: 0.35 },
    paint: (pb, rough) => paintTile(pb, rough, at),
  });

export default [
  piece('wall', [W, H], wall),
  piece('floor', [W, 96], ground),
  piece('tail-in', [CAMPER.depth, H], tailEnd),
  piece('nose-in', [CAMPER.depth, H], noseEnd),
  piece('section', [W, H], section),
];
