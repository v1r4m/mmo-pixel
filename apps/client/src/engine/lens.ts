import { TEXELS_PER_METER } from '@caravan/shared';

/**
 * 시프트 렌즈: 카메라는 수평(-z)을 보고, 내려다보는 각은 투영을 위아래로 옮겨 만든다.
 * 그러면 카메라를 향한 세로면이 화면과 평행해서 텍셀이 정확한 정사각형으로 남는다.
 * 카메라를 숙이면 세로 텍셀이 cos(각)배로 줄어 정수배가 깨진다. (docs/design/02-art-bible.md §2)
 */
export const FOV_DEG = 28;
export const PITCH_DEG = 20;

const HALF_FOV = Math.tan(((FOV_DEG / 2) * Math.PI) / 180);

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Lens {
  /** 초점 평면에서 1텍셀이 차지하는 화면 픽셀 수. 정수 */
  readonly scale: number;
  /** 초점이 놓이는 화면 픽셀 경계 (왼쪽 위 기준) */
  readonly center: readonly [x: number, y: number];
  /** 화면 격자에 맞춘 초점 */
  readonly focus: Point;
  readonly position: Point;
  /** 투영 이동량, 픽셀 */
  readonly offset: readonly [x: number, y: number];
}

export const texelScale = (height: number): number => Math.max(1, Math.round(height / 360));

/**
 * 1텍셀을 1픽셀로 그릴 때 쓰는 초점. 인물의 가운데 텍셀은 자리의 양옆으로 반씩 걸치므로 가로는 반 칸을 더한다.
 * 이렇게 맞추지 않으면 눈처럼 1텍셀인 것이 이웃과 섞여 사라진다.
 */
export function onTexels({ x, y, z }: Point): Point {
  return {
    x: (Math.floor(x * TEXELS_PER_METER) + 0.5) / TEXELS_PER_METER,
    y: Math.round(y * TEXELS_PER_METER) / TEXELS_PER_METER,
    z,
  };
}

/**
 * @param zoom 배율에 더하는 값. 실내는 1. 다가가는 동안에만 소수다
 * @param pitch 내려보는 각, 도. 하늘과 먼 도시가 보이는 구역은 낮춘다
 */
export function computeLens(width: number, height: number, focus: Point, zoom = 0, pitch = PITCH_DEG): Lens {
  const drop = Math.tan((pitch * Math.PI) / 180);
  const scale = texelScale(height) + zoom;
  const pixelsPerMeter = TEXELS_PER_METER * scale;
  const distance = height / 2 / HALF_FOV / pixelsPerMeter;
  // 초점을 화면 픽셀 단위로만 움직여야 초점 평면의 텍셀이 픽셀 경계에 놓인다
  const snap = (v: number): number => Math.round(v * pixelsPerMeter) / pixelsPerMeter;
  const at = { x: snap(focus.x), y: snap(focus.y), z: focus.z };
  const center = [Math.floor(width / 2), Math.floor(height / 2)] as const;
  return {
    scale,
    center,
    focus: at,
    position: { x: at.x, y: at.y + distance * drop, z: at.z + distance },
    offset: [width / 2 - center[0], height / 2 - center[1] + distance * drop * pixelsPerMeter],
  };
}

/** 공간의 한 점이 놓이는 화면 자리, 물리 픽셀 (왼쪽 위 기준). 렌즈보다 뒤에 있는 점에는 쓰지 않는다 */
export function onScreen(
  { scale, center, focus, position }: Lens,
  { x, y, z }: Point,
): [x: number, y: number] {
  const near = TEXELS_PER_METER * scale;
  const distance = position.z - focus.z;
  const size = (near * distance) / (position.z - z);
  const horizon = center[1] - (position.y - focus.y) * near;
  return [center[0] + (x - position.x) * size, horizon + (position.y - y) * size];
}
