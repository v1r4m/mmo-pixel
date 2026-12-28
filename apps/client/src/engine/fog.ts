import {
  atan,
  Fn,
  float,
  getViewPosition,
  If,
  Loop,
  max,
  min,
  mix,
  screenUV,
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
}

/** 등 둘레의 공기가 빛나는 정도 */
const HAZE = 0.32;
/** 등 가까이를 지나는 눈길을 이만큼 멀리 본다. 등 한가운데가 하얗게 타지 않게 한다, m */
const CORE = 1.1;

/**
 * 다 그린 그림 위에 공기를 입힌다. 먼 것은 안개색에 잠기고, 등 둘레의 안개는 그 등의 색으로 빛난다.
 * 재질이 아니라 여기서 하므로 `light` 보기에 안개가 섞이지 않는다.
 */
export function throughFog(
  seen: TextureNode<'vec4'>,
  depth: TextureNode,
  camera: PerspectiveCamera,
  { color, density, lamps, from }: FogSource,
): Node<'vec4'> {
  const spots = uniformArray<'vec4'>(lamps.spots, 'vec4');
  const glows = uniformArray<'vec3'>(lamps.glows, 'vec3');
  const tint = uniform(color);
  const inverse = uniform(camera.projectionMatrixInverse);
  const world = uniform(camera.matrixWorld);
  return Fn(() => {
    const inView = getViewPosition(screenUV, (depth as unknown as Node<'vec4'>).r, inverse);
    const eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    const there = world.mul(vec4(inView, 1)).xyz.toVar();
    const path = there.sub(eye).toVar();
    const far = path.length().toVar();
    const way = path.div(far).toVar();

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

    // 땅에 가까울수록 짙다
    const depthInFog = max(float(from).sub(there.z), 0);
    const low = min(there.y.max(0).mul(-0.09).exp(), 1).mul(0.6).add(0.4);
    const veil = depthInFog.mul(density).mul(low).negate().exp().oneMinus();
    const rgb = mix(seen.rgb, tint, veil).add(air.div(air.add(1)));
    return vec4(rgb, seen.a);
  })() as Node<'vec4'>;
}
