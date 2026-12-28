import { TEXELS_PER_METER } from '@caravan/shared';
import { signal } from '@preact/signals';
import type { View } from '../engine/framing.ts';
import type { Stride } from '../entities/hero.ts';
import { still } from '../entities/hero.ts';

/** 서 있을 때 고를 수 있는 자세. 걸음은 다리가 가장 벌어진 순간에 멈춘다 */
export const POSES: readonly (Stride & { readonly name: string })[] = [
  { name: '서기', clip: 'idle', phase: 0 },
  { name: '걷기', clip: 'walk', phase: 0 },
  { name: '달리기', clip: 'run', phase: 0.25 },
];
const EIGHTH = Math.PI / 4;
/** 원래 구도에서 옮길 수 있는 거리, m. 넘으면 만들지 않은 땅이 보인다 */
const REACH = {
  outside: { x: 5, down: 1, up: 3 },
  inside: { x: 2, down: 0.5, up: 0.5 },
} as const;
/** 더 다가갈 수 있는 배율. 도트가 뭉개지지 않게 정수로만 */
export const CLOSEST = 3;
/** 구도를 옮기는 속도, m/s */
const PACE = { usual: 2.5, slow: 0.6 };

const within = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

interface Body extends Stride {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly within: number;
}

/** 사진 모드의 구도와 자세. 내 화면에서만 바뀌고 서버와 남들은 모른다 */
export class PhotoModel {
  readonly on = signal(false);
  readonly zoom = signal(0);
  readonly pose = signal(0);
  /** 앉거나 누워 있어 자세를 바꿀 수 없다 */
  readonly resting = signal(false);
  /** 처음 바라보던 쪽에서 돌린 횟수. 한 번에 45도 */
  #turns = 0;
  #shift = { x: 0, y: 0 };
  #inside = false;

  toggle(on = !this.on.value): void {
    if (on === this.on.value) return;
    this.on.value = on;
    this.#turns = 0;
    this.pose.value = 0;
    this.reset();
  }

  /** 처음 구도로 */
  reset(): void {
    this.#shift = { x: 0, y: 0 };
    this.zoom.value = 0;
  }

  closer(by: number): void {
    this.zoom.value = within(this.zoom.value + by, 0, CLOSEST);
  }

  turn(by: number): void {
    if (!this.resting.value) this.#turns += by;
  }

  strike(by: number): void {
    if (!this.resting.value) this.pose.value = (this.pose.value + by + POSES.length) % POSES.length;
  }

  /** 누르고 있는 이동 키로 구도를 옮긴다. 위를 누르면 위를 본다 */
  steer(keys: { readonly x: number; readonly z: number; readonly slow: boolean }, dt: number): void {
    const step = (keys.slow ? PACE.slow : PACE.usual) * dt;
    this.#move(keys.x * step, -keys.z * step);
  }

  /** 그림을 잡고 끈 만큼 옮긴다. 물리 픽셀, scale은 텍셀 하나의 화면 픽셀 */
  drag(dx: number, dy: number, scale: number): void {
    const metre = TEXELS_PER_METER * scale;
    this.#move(-dx / metre, dy / metre);
  }

  #move(x: number, y: number): void {
    const reach = REACH[this.#inside ? 'inside' : 'outside'];
    this.#shift = {
      x: within(this.#shift.x + x, -reach.x, reach.x),
      y: within(this.#shift.y + y, -reach.down, reach.up),
    };
  }

  /**
   * 원래 구도에 고른 만큼을 더한다. 다가가도 인물은 화면의 같은 자리에 남는다.
   * 초점의 z는 그대로라 인물의 도트가 정수배로 남는다
   * @param usual 다가가기 전의 배율
   * @param street 길의 양 끝. 그 너머에는 땅이 없다
   */
  framed<To extends View>(
    view: To,
    body: Body,
    usual: number,
    street: { readonly left: number; readonly right: number },
  ): To {
    if (!this.on.value) return view;
    this.#inside = body.within > 0.5;
    const { x, y, z } = view.focus;
    // 끝에 닿은 뒤에도 쌓이면 되돌릴 때 한참 멈춰 있는다
    this.#shift.x = within(this.#shift.x, Math.min(0, street.left - x), Math.max(0, street.right - x));
    this.#move(0, 0);
    const near = usual / (usual + this.zoom.value);
    const toward = (from: number, to: number, by: number): number => from + (to - from) * near + by;
    return {
      ...view,
      focus: { x: toward(body.x, x, this.#shift.x), y: toward(body.y, y, this.#shift.y), z },
    };
  }

  /** 고른 자세를 입힌다. 쉬는 사람은 그대로다 */
  posed<To extends Body>(body: To): To {
    if (!this.on.value) return body;
    this.resting.value = still(body.clip) && body.clip !== 'idle';
    const pose = POSES[this.pose.value];
    if (this.resting.value || !pose) return body;
    const { clip, phase } = pose;
    return { ...body, heading: body.heading + this.#turns * EIGHTH, clip, phase };
  }
}

/** 파일 이름. 찍은 때를 적어 겹치지 않는다 */
export function photoName(at: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  return `caravan-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.png`;
}
