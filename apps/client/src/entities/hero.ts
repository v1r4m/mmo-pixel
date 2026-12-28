import type { Door, Mover, Place, Seen, Steer } from '@caravan/shared';
import * as sim from '@caravan/shared';
import { TEXELS_PER_METER } from '@caravan/shared';
import type { Clip } from '../looks/sheet.ts';
import { CLIPS } from '../looks/sheet.ts';

export type { Block, Door, Ground, Home, Place, Steer } from '@caravan/shared';
export { ENTER, free } from '@caravan/shared';

/** 다리의 움직임 */
export interface Stride {
  readonly clip: Clip;
  readonly phase: number;
}

/** 이동의 결과(`shared/sim`)에 보이는 동작을 더한 것 */
export interface Hero extends Mover, Stride {}

export const standing = (...at: Parameters<typeof sim.standing>): Hero => ({
  ...sim.standing(...at),
  clip: 'idle',
  phase: 0,
});

/** 이보다 느리면 벽에 막혀 비비는 것이다, m/s */
const GLIDE = 0.5;

/** 제자리에서 숨만 쉬는 동작인지 */
export const still = (clip: Clip): boolean => CLIPS[clip].cycle === 0;

/** 구르는 그림은 아직 없다. 그때까지 달리는 동작을 쓴다 */
const clipOf = (gait: Mover['gait']): Clip => (gait === 'roll' ? 'run' : gait);

/** 걸은 거리만큼 동작을 돌린다. 발이 미끄러지지 않는다 */
export const stepped = (phase: number, clip: Clip, metres: number): number =>
  (phase + (metres * TEXELS_PER_METER) / CLIPS[clip].cycle) % 1;

export function pass(within: number, door: Door): Pick<Hero, 'x' | 'y' | 'z' | 'within' | 'gait' | 'clip'> {
  const at = sim.pass(within, door);
  return { ...at, clip: clipOf(at.gait) };
}

/** 한 프레임. 서버 없이 혼자 걸을 때 */
export const walk = (hero: Hero, steer: Steer, dt: number, place: Place): Hero =>
  follow(hero, sim.step(hero, steer, dt, place), dt);

/** 이동의 결과에 동작을 입힌다 */
export function follow<To extends Seen>(
  hero: Stride & { readonly x: number; readonly z: number },
  next: To,
  dt: number,
): To & Stride {
  // 문을 다 지난 순간에도 마지막 걸음은 걷던 동작이다
  const moved = Math.hypot(next.x - hero.x, next.z - hero.z);
  // 서버와 걸을 때 그림은 판정보다 한 틱 늦다. 다 멈출 때까지는 걷던 다리를 멈추지 않는다
  const gliding = next.gait === 'idle' && CLIPS[hero.clip].cycle > 0 && moved > GLIDE * dt;
  const clip = gliding ? hero.clip : clipOf(next.gait);
  const phase = CLIPS[clip].cycle === 0 ? 0 : stepped(hero.phase, clip, moved);
  return { ...next, clip, phase };
}
