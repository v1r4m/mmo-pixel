import { TEXELS_PER_METER } from '@caravan/shared';
import type { Clip } from '../looks/sheet.ts';
import { CLIPS } from '../looks/sheet.ts';

/** 바닥 위의 네모, m */
export interface Block {
  readonly left: number;
  readonly right: number;
  readonly back: number;
  readonly front: number;
}

export interface Ground {
  /** 이 밖으로는 나가지 못한다 */
  readonly bounds: Block;
  readonly blocks: readonly Block[];
}

/** 집의 문. 밀고 들어가면 정해진 길로 걸어 드나든다 */
export interface Door {
  readonly x: number;
  /** 문짝의 절반 폭에서 어깨를 뺀 것 */
  readonly half: number;
  /** 밖에서 멈추는 z와 안에서 멈추는 z */
  readonly outside: number;
  readonly inside: number;
  /** 실내 바닥의 높이 */
  readonly floor: number;
}

export interface Place {
  readonly street: Ground;
  readonly home?: { readonly ground: Ground; readonly door: Door };
}

export interface Hero {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly clip: Clip;
  readonly phase: number;
  /** 들어간 정도, 0 밖 … 1 안. 사이에서는 스스로 걷는다 */
  readonly within: number;
  /** 문을 지나는 중이면 떠난 자리와 방향 */
  readonly passing?: { readonly x: number; readonly z: number; readonly way: 1 | -1 };
}

export interface Steer {
  /** -1..1 */
  readonly x: number;
  readonly z: number;
  readonly slow: boolean;
}

/** 문을 지나는 시간, 초. 벽이 걷히고 카메라가 다가가는 시간이기도 하다 */
export const ENTER = 0.4;
/** 동작이 초당 10장으로 보이는 속도, m/s */
const WALK = 1.5;
const RUN = 3.3;
/** 발이 차지하는 절반 크기. 판으로 서 있어 앞뒤로는 얇다 */
const FOOT = { x: 0.2, z: 0.1 };
/** 한 번에 이보다 멀리 옮기지 않는다. 얇은 기둥을 뛰어넘지 않게 한다 */
const STRIDE = 0.05;

export const standing = (x: number, z: number, heading: number, y = 0, within = 0): Hero => ({
  x,
  y,
  z,
  heading,
  clip: 'idle',
  phase: 0,
  within,
});

export function free({ bounds, blocks }: Ground, x: number, z: number): boolean {
  if (x - FOOT.x < bounds.left || x + FOOT.x > bounds.right) return false;
  if (z - FOOT.z < bounds.back || z + FOOT.z > bounds.front) return false;
  return !blocks.some(
    (b) => x + FOOT.x > b.left && x - FOOT.x < b.right && z + FOOT.z > b.back && z - FOOT.z < b.front,
  );
}

/** 걸은 거리만큼 동작을 돌린다. 발이 미끄러지지 않는다 */
export const stepped = (phase: number, clip: Clip, metres: number): number =>
  (phase + (metres * TEXELS_PER_METER) / CLIPS[clip].cycle) % 1;

/** 문을 지나는 길의 한 점. from은 떠난 자리이고, way가 1이면 들어간다 */
export function pass(
  within: number,
  door: Door,
  from: { readonly x: number; readonly z: number } = { x: door.x, z: door.outside },
  way: 1 | -1 = 1,
): Pick<Hero, 'x' | 'y' | 'z' | 'within' | 'clip'> {
  const f = way > 0 ? within : 1 - within;
  const to = way > 0 ? door.inside : door.outside;
  return {
    x: from.x + (door.x - from.x) * f,
    // 문지방에 닿을 즈음 디딤판을 다 오른다
    y: door.floor * Math.min(1, within * 2.2),
    z: from.z + (to - from.z) * f,
    within,
    clip: f < 1 ? 'walk' : 'idle',
  };
}

/** 한 프레임. 벽을 비스듬히 밀면 벽을 따라 미끄러진다 */
export function walk(hero: Hero, steer: Steer, dt: number, place: Place): Hero {
  const { home, street } = place;
  if (hero.passing && home) {
    const { passing, ...rest } = hero;
    const within = Math.min(1, Math.max(0, hero.within + (dt / ENTER) * passing.way));
    const next = pass(within, home.door, passing, passing.way);
    const phase = stepped(hero.phase, 'walk', Math.hypot(next.x - hero.x, next.z - hero.z));
    return { ...rest, ...next, phase, ...(next.clip === 'walk' && { passing }) };
  }
  const push = Math.hypot(steer.x, steer.z);
  if (!push) return hero.clip === 'idle' ? hero : { ...hero, clip: 'idle', phase: 0 };

  const inside = hero.within > 0.5;
  const ground = inside && home ? home.ground : street;
  const clip = steer.slow || inside ? 'walk' : 'run';
  const far = (clip === 'walk' ? WALK : RUN) * dt;
  const [dx, dz] = [steer.x / push, steer.z / push];
  let { x, z } = hero;
  const strides = Math.ceil(far / STRIDE);
  for (let i = 0; i < strides; i++) {
    const [nx, nz] = [x + (dx * far) / strides, z + (dz * far) / strides];
    if (free(ground, nx, z)) x = nx;
    if (free(ground, x, nz)) z = nz;
  }
  const heading = Math.atan2(dz, dx);
  if (home && Math.abs(x - home.door.x) < home.door.half) {
    const way = inside ? -1 : 1;
    const at = inside ? home.door.inside + 0.2 : home.door.outside + 0.1;
    // 문 쪽으로 밀고 있을 때만. 곁을 지나가다 빨려 들지 않는다
    if (dz * way < -0.5 && (z - at) * way <= 0)
      return { ...hero, x, z, heading, clip: 'walk', passing: { x, z, way } };
  }
  const moved = Math.hypot(x - hero.x, z - hero.z);
  // 벽에 막히면 제자리에서 다리만 젓지 않는다
  if (moved < far * 0.1) return { ...hero, x, z, heading, clip: 'idle', phase: 0 };
  return { ...hero, x, z, heading, clip, phase: stepped(hero.phase, clip, moved) };
}
