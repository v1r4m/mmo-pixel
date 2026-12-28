/** vendor/pixelcore는 타입 없는 JS다. 클라이언트가 쓰는 호출만 적는다 */
declare module '*/pixelcore/assets/engine/pixelcore.js' {
  export function rampFrom(anchors: readonly number[], steps: number): readonly number[];
}

declare module '*/pixelcore/assets/engine/body/onTwo.js' {
  export function onTwo(options?: { drawn?: 'solid' | 'side'; show?: number }): {
    readonly built: unique symbol;
  };
}

declare module '*/pixelcore/assets/engine/body.js' {
  export interface Pose {
    legs: 'stand' | 'walk' | 'free' | 'sit';
    stride: number;
    halfStride: number;
    yaw: number;
    bow: number;
    /** 고개. +는 숙임 */
    nod: number;
    crouch: number;
    bob: number;
    breath: number;
    /** 엉덩이가 옆으로 옮겨 간 텍셀 */
    shift: number;
    /** 고개를 돌린 각, 라디안 */
    headYaw: number;
    /** 1이면 눈을 감는다 */
    blink: number;
    /** 가까운 발 앞·위, 먼 발 앞·위. NaN이면 legs가 정한다 */
    feet: Float64Array;
    hands: Float64Array;
    handsZ: Float64Array;
    /** 발이 옆으로 벌어진 만큼. NaN이면 legs가 정한다 */
    feetZ: Float64Array;
    /** 앉은 엉덩이의 높이. NaN이면 키의 0.26 */
    seat: number;
  }
  export interface Figure {
    readonly part: Readonly<Record<string, number>>;
    /** 1 앞에서, 0 옆에서, -1 뒤에서 본다 */
    readonly front: number;
    /** 부위 번호마다 첫 색 번호와 단계 수 */
    readonly info: { readonly key0: Uint8Array; readonly steps: Uint8Array };
    readonly colors: ArrayLike<number>;
    capsuleZ(
      u0: number,
      v0: number,
      z0: number,
      u1: number,
      v1: number,
      z1: number,
      r0: number,
      r1: number,
      part: number | undefined,
    ): void;
  }
  export interface Joints {
    readonly H: number;
    readonly hipV: number;
    readonly chestU: number;
    readonly headU: number;
    readonly headV: number;
  }
  export interface Body {
    readonly pose: Pose;
    readonly fig: Figure;
    readonly dims: { readonly hipV: number };
    readonly drape?: { steady(pace: number, wind: number): void; still(): void };
    set(
      pose: string | { near: readonly number[]; far: readonly number[]; lap?: boolean; legs?: string },
      k?: number,
    ): Body;
    build(): void;
  }
  export function createBody(options: {
    built: unknown;
    row: Record<string, unknown>;
    size: number;
    colors: Record<string, readonly number[] | number>;
    tone?: 'form' | 'flat';
    light?: readonly [number, number];
    parts?: Record<string, { ramp: readonly number[]; flat?: boolean }>;
    add?: (fig: Figure, joints: Joints, layer: string) => void;
  }): Body;
}

declare module '*/pixelcore/assets/engine/body/stamps.js' {
  import type { Body } from '*/pixelcore/assets/engine/body.js';
  export interface Stamp {
    readonly n: number;
    readonly x: Int16Array;
    readonly y: Int16Array;
    readonly w: Uint8Array;
    readonly h: Uint8Array;
    readonly key: Uint8Array;
    readonly nrm: Uint16Array;
    readonly colors: ArrayLike<number>;
  }
  export function stampFigure(body: Body, options?: { round?: number }): Stamp;
}
