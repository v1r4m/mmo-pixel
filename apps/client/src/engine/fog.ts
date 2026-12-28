import {
  atan,
  Fn,
  float,
  getViewPosition,
  If,
  Loop,
  max,
  min,
  screenUV,
  select,
  sqrt,
  uniform,
  uniformArray,
  vec3,
  vec4,
} from 'three/tsl';
import type { Color, Node, PerspectiveCamera, TextureNode } from 'three/webgpu';
import type { LampPool } from './lamps.ts';
import { LAMP_SLOTS } from './lamps.ts';

export interface FogSource {
  readonly color: Color;
  /** 1m에 짙어지는 정도 */
  readonly density: number;
  readonly lamps: LampPool;
  /** 안개가 시작되는 z. 이보다 앞은 맑다: 주인공이 흐려지지 않는다 */
  readonly from: number;
  /** 해나 달이 긋는 빛줄기의 세기. 기본 1 */
  readonly rays?: number;
}

/** 이 뒤에는 원경판만 있다. 판은 스스로 안개에 잠겨 있고 도트가 보여야 하므로 안개와 심도를 약하게 건다 */
export const BACKDROP_Z = -22.6;
/** 원경판에 거는 안개와 심도의 비율 */
export const backdrop = (z: Node<'float'>, share: number): Node<'float'> =>
  select(z.lessThan(BACKDROP_Z), float(share), float(1));

/** 등 둘레의 공기가 빛나는 정도 */
const HAZE = 0.32;
/** 등 가까이를 지나는 눈길을 이만큼 멀리 본다. 등 한가운데가 하얗게 타지 않게 한다, m */
const CORE = 1.1;

/** 화면의 한 점을 지나는 눈길: 눈의 자리, 방향, 처음 닿는 물건까지의 거리 */
export function sightline(depth: TextureNode, camera: PerspectiveCamera) {
  const inverse = uniform(camera.projectionMatrixInverse);
  const world = uniform(camera.matrixWorld);
  const inView = getViewPosition(screenUV, (depth as unknown as Node<'vec4'>).r, inverse);
  const eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
  const there = world.mul(vec4(inView, 1)).xyz.toVar();
  const path = there.sub(eye).toVar();
  const far = path.length().toVar();
  return { eye, there, far, way: path.div(far).toVar() };
}
export type Sightline = ReturnType<typeof sightline>;

/** 먼 것이 안개색에 잠긴 정도, 0..1. 땅에 가까울수록 짙다 */
export function veilAt({ there }: Sightline, { density, from }: FogSource): Node<'float'> {
  const inFog = max(float(from).sub(there.z), 0);
  const low = min(there.y.max(0).mul(-0.09).exp(), 1).mul(0.6).add(0.4);
  return inFog.mul(density).mul(low).negate().exp().oneMinus().mul(backdrop(there.z, 0.12));
}

/** 등 둘레에서 빛나는 공기. 부드러운 빛이라 절반 해상도로 그려도 된다 */
export function lampHaze({ eye, far, way }: Sightline, { density, lamps }: FogSource): Node<'vec3'> {
  const spots = uniformArray<'vec4'>(lamps.spots, 'vec4');
  const glows = uniformArray<'vec3'>(lamps.glows, 'vec3');
  const air = vec3(0).toVar();
  Loop(LAMP_SLOTS, ({ i }) => {
    const spot = spots.element(i);
    const to = spot.xyz.sub(eye).toVar();
    const along = to.dot(way).toVar();
    const miss = to.sub(way.mul(along)).toVar();
    const h = sqrt(miss.dot(miss).add(CORE * CORE)).toVar();
    const edge = float(1)
      .sub(h.div(spot.w.mul(0.6)))
      .toVar();
    If(edge.greaterThan(0), () => {
      // 눈길을 따라 1/거리²을 더한 값. 물건 뒤의 공기는 세지 않는다
      const sum = atan(far.sub(along).div(h))
        .sub(atan(along.negate().div(h)))
        .div(h);
      air.addAssign(glows.element(i).mul(sum).mul(edge).mul(edge));
    });
  });
  air.mulAssign(density * HAZE);
  return air.div(air.add(1));
}

export const inFn = <T extends 'float' | 'vec3' | 'vec4'>(build: () => Node<T>): Node<T> =>
  Fn(build as never)() as Node<T>;
