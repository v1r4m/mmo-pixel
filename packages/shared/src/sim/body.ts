import type { Gait, Mover, Place, Steer } from './move.ts';
import { isRest, RESTS, step } from './move.ts';

/**
 * 서버와 주고받는 몸의 상태. `Mover`를 숫자 한 줄로 편 것이라 스키마에 그대로 실린다.
 * 다음 틱을 셈하는 데 드는 값이 모두 있어야 예측이 서버와 어긋나지 않는다
 */
export interface Body {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** `GAITS`의 번호 */
  gait: number;
  within: number;
  home: string;
  /** 문을 지나는 방향. 0이면 지나는 중이 아니다 */
  way: number;
  /** 문을 지나면 떠난 자리, 쉬는 중이면 일어설 자리 */
  fromX: number;
  fromZ: number;
  rollX: number;
  rollZ: number;
  /** 0이면 구르는 중이 아니다 */
  rollLeft: number;
  rest: number;
  held: boolean;
}

/** 한 틱의 입력 */
export interface Command {
  moveX: number;
  moveZ: number;
  /** `BUTTON`의 합 */
  buttons: number;
}

/** 남에게 보이는 만큼 */
export type Seen = Pick<Mover, 'x' | 'y' | 'z' | 'heading' | 'gait' | 'within' | 'home'>;

export const GAITS: readonly Gait[] = ['idle', 'walk', 'run', 'roll', ...RESTS];
export const BUTTON = { slow: 1, roll: 2 } as const;

export function moverOf(body: Body): Mover {
  const { x, y, z, heading, within, home, rest, held, way, fromX, fromZ, rollX, rollZ, rollLeft } = body;
  const gait = GAITS[body.gait] ?? 'idle';
  return {
    x,
    y,
    z,
    heading,
    gait,
    within,
    home,
    rest,
    held,
    ...(way !== 0 && { passing: { x: fromX, z: fromZ, way: way > 0 ? 1 : -1 } }),
    ...(isRest(gait) && { resting: { x: fromX, z: fromZ } }),
    ...(rollLeft > 0 && { roll: { x: rollX, z: rollZ, left: rollLeft } }),
  };
}

export function bodyOf({ passing, roll, resting, gait, ...rest }: Mover): Body {
  return {
    ...rest,
    gait: GAITS.indexOf(gait),
    way: passing?.way ?? 0,
    fromX: passing?.x ?? resting?.x ?? 0,
    fromZ: passing?.z ?? resting?.z ?? 0,
    rollX: roll?.x ?? 0,
    rollZ: roll?.z ?? 0,
    rollLeft: roll?.left ?? 0,
  };
}

/** 스키마 객체에는 펼치기(`...`)가 듣지 않아 이름으로 옮긴다 */
export function copyBody(to: Body, from: Body): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.heading = from.heading;
  to.gait = from.gait;
  to.within = from.within;
  to.home = from.home;
  to.way = from.way;
  to.fromX = from.fromX;
  to.fromZ = from.fromZ;
  to.rollX = from.rollX;
  to.rollZ = from.rollZ;
  to.rollLeft = from.rollLeft;
  to.rest = from.rest;
  to.held = from.held;
}

/** 방향은 float32로 간다. 보내기 전에 줄여야 내 예측도 서버가 받을 값으로 셈한다 */
export function commandOf({ x, z, slow, roll }: Steer): Command {
  return {
    moveX: Math.fround(x),
    moveZ: Math.fround(z),
    buttons: (slow ? BUTTON.slow : 0) | (roll ? BUTTON.roll : 0),
  };
}

/** 한 틱. 서버의 판정과 클라이언트의 예측이 모두 이것을 부른다 */
export function advance(body: Body, { moveX, moveZ, buttons }: Command, dt: number, place: Place): void {
  const steer = {
    x: moveX,
    z: moveZ,
    slow: (buttons & BUTTON.slow) !== 0,
    roll: (buttons & BUTTON.roll) !== 0,
  };
  copyBody(body, bodyOf(step(moverOf(body), steer, dt, place)));
}
