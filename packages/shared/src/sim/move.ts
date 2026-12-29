import type { Ground } from './ground.ts';
import { slide } from './ground.ts';

/**
 * 이동의 규칙. 서버와 클라이언트가 같은 함수를 쓴다. (docs/design/03-architecture.md §5.3)
 * 시각을 읽거나 난수를 뽑지 않는다: 같은 상태와 입력이면 언제나 같은 결과다
 */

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

export interface Home {
  /** 어느 집인지. 비어 있지 않은 글 */
  readonly id: string;
  readonly ground: Ground;
  readonly door: Door;
}

/** 한 사람이 걸을 수 있는 곳 */
export interface Place {
  readonly street: Ground;
  /** 문이 열리는 집들. 들어가 있는 집은 반드시 든다 */
  readonly homes?: readonly Home[];
}

/** 자리를 잡고 쉬는 자세 */
export const RESTS = ['sit', 'lie', 'lean', 'recline'] as const;
export type Rest = (typeof RESTS)[number];
export type Gait = 'idle' | 'walk' | 'run' | 'roll' | Rest;
export const isRest = (gait: Gait): gait is Rest => (RESTS as readonly Gait[]).includes(gait);

export interface Mover {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 라디안: 0 오른쪽, π/2 보는 사람 쪽 */
  readonly heading: number;
  readonly gait: Gait;
  /** 들어간 정도, 0 밖 … 1 안. 사이에서는 스스로 걷는다 */
  readonly within: number;
  /** 들어가 있거나 문을 지나고 있는 집. 밖이면 빈 글 */
  readonly home: string;
  /** 문을 지나는 중이면 떠난 자리와 방향 */
  readonly passing?: { readonly x: number; readonly z: number; readonly way: 1 | -1 };
  /** 구르는 중이면 방향과 남은 시간, 초 */
  readonly roll?: { readonly x: number; readonly z: number; readonly left: number };
  /** 쉬는 중이면 일어설 자리 */
  readonly resting?: { readonly x: number; readonly z: number };
  /** 다시 구를 수 있을 때까지, 초 */
  readonly rest: number;
  /** 지난번에 구르기를 누르고 있었는지. 누르고 있어도 한 번만 구른다 */
  readonly held: boolean;
}

export interface Steer {
  /** 가려는 방향. 길이는 상관없다 */
  readonly x: number;
  readonly z: number;
  /** 달린다 */
  readonly fast: boolean;
  readonly roll?: boolean;
}

/** 문을 지나는 시간, 초. 벽이 걷히고 카메라가 다가가는 시간이기도 하다 */
export const ENTER = 0.4;
/** 평소에는 걷고, 누르고 있으면 달린다, m/s */
export const SPEED = { walk: 3.3, run: 5.2 } as const;
/** 좁은 차 안에서는 천천히 */
export const INDOORS = { walk: 1.5, run: 3.3 } as const;
/** 구르기: 걸리는 시간, 속도, 다음 구르기까지 쉬는 시간 */
export const ROLL = { time: 0.4, speed: 5.5, rest: 0.4 } as const;
/** 이보다 작게 남은 것은 셈의 오차다 */
const TINY = 1e-9;

export const standing = (x: number, z: number, heading: number, y = 0, within = 0, home = ''): Mover => ({
  x,
  y,
  z,
  heading,
  gait: 'idle',
  within,
  home,
  rest: 0,
  held: false,
});

/** 문을 지나는 길의 한 점. from은 떠난 자리이고, way가 1이면 들어간다 */
export function pass(
  within: number,
  door: Door,
  from: { readonly x: number; readonly z: number } = { x: door.x, z: door.outside },
  way: 1 | -1 = 1,
): Pick<Mover, 'x' | 'y' | 'z' | 'within' | 'gait'> {
  const f = way > 0 ? within : 1 - within;
  const to = way > 0 ? door.inside : door.outside;
  return {
    x: from.x + (door.x - from.x) * f,
    // 문지방에 닿을 즈음 디딤판을 다 오른다
    y: door.floor * Math.min(1, within * 2.2),
    z: from.z + (to - from.z) * f,
    within,
    gait: f < 1 ? 'walk' : 'idle',
  };
}

/** 길이 1의 방향. 멈췄거나 잘못된 입력이면 null */
function aim(x: number, z: number): readonly [x: number, z: number] | null {
  const length = Math.sqrt(x * x + z * z);
  return length > 0 && length < Number.POSITIVE_INFINITY ? [x / length, z / length] : null;
}

/** dt초 뒤. 벽을 비스듬히 밀면 벽을 따라 미끄러진다 */
export function step(before: Mover, steer: Steer, dt: number, place: Place): Mover {
  const { homes = [], street } = place;
  const pressed = steer.roll === true;
  const { passing, roll: rolling, resting, ...still } = before;
  const here = homes.find(({ id }) => id === before.home);
  // 있던 집이 떠났으면 그 자리의 길 위에 선 것이다
  const lost = !here && before.home !== '' && { home: '', within: 0, y: 0 };
  const to = aim(steer.x, steer.z);
  // 쉬는 사람은 걷거나 구르려 할 때 선 자리로 일어선다. 있던 집이 떠났을 때도 마찬가지다
  const stays = resting && !lost && !to && !(pressed && !before.held);
  const up = resting && !stays && { ...resting, y: here?.door.floor ?? 0 };
  const mover = { ...still, ...up, ...lost, rest: Math.max(0, before.rest - dt), held: pressed };
  if (stays) return { ...mover, resting };
  if (passing && here) {
    const gone = before.within + (dt / ENTER) * passing.way;
    // 끝은 정확히 0과 1이다. 셈의 오차가 남으면 밖에 서고도 조금 들어간 사람이 된다
    const within = gone < TINY ? 0 : gone > 1 - TINY ? 1 : gone;
    const next = pass(within, here.door, passing, passing.way);
    return {
      ...mover,
      ...next,
      home: within === 0 ? '' : here.id,
      ...(next.gait === 'walk' && { passing }),
    };
  }

  const inside = here !== undefined && before.within > 0.5;
  let { x, z, rest, heading } = mover;
  let left = dt;

  let roll = rolling;
  if (!roll && pressed && !before.held && rest <= TINY && !inside) {
    const [rx, rz] = to ?? [Math.cos(heading), Math.sin(heading)];
    roll = { x: rx, z: rz, left: ROLL.time };
    heading = Math.atan2(rz, rx);
  }
  if (roll) {
    const spent = Math.min(left, roll.left);
    ({ x, z } = slide(street, { x, z }, roll.x * ROLL.speed * spent, roll.z * ROLL.speed * spent));
    left -= spent;
    const more = roll.left - spent;
    if (more > TINY) return { ...mover, x, z, rest, heading, gait: 'roll', roll: { ...roll, left: more } };
    // 구르기가 틱 가운데에서 끝나면 남은 시간만큼 이어서 걷는다
    rest = Math.max(0, ROLL.rest - left);
    if (left <= TINY)
      return { ...mover, x, z, rest, heading, gait: to ? (steer.fast ? 'run' : 'walk') : 'idle' };
  }

  if (!to) return { ...mover, x, z, rest, heading, gait: 'idle' };
  const [dx, dz] = to;
  const gait = steer.fast ? 'run' : 'walk';
  const far = (inside ? INDOORS : SPEED)[gait] * left;
  const from = { x, z };
  ({ x, z } = slide(inside ? here.ground : street, from, dx * far, dz * far));
  heading = Math.atan2(dz, dx);
  const near = inside ? here : homes.find(({ door }) => Math.abs(x - door.x) < door.half);
  if (near && Math.abs(x - near.door.x) < near.door.half) {
    const { door, id } = near;
    const way = inside ? -1 : 1;
    const at = inside ? door.inside + 0.2 : door.outside + 0.1;
    // 문 쪽으로 밀고 있을 때만. 곁을 지나가다 빨려 들지 않는다
    if (dz * way < -0.5 && (z - at) * way <= 0)
      return { ...mover, x, z, rest, heading, home: id, gait: 'walk', passing: { x, z, way } };
  }
  const [mx, mz] = [x - from.x, z - from.z];
  // 벽에 막히면 제자리에서 다리만 젓지 않는다
  const stuck = Math.sqrt(mx * mx + mz * mz) < far * 0.1;
  return { ...mover, x, z, rest, heading, gait: stuck ? 'idle' : gait };
}
