import {
  Fn,
  float,
  interleavedGradientNoise,
  Loop,
  lightShadowMatrix,
  max,
  mix,
  rtt,
  screenCoordinate,
  screenUV,
  select,
  sin,
  smoothstep,
  texture,
  texture3D,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { DirectionalLight, Node, TextureNode } from 'three/webgpu';
import {
  ClampToEdgeWrapping,
  Data3DTexture,
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  Vector2,
  Vector3,
} from 'three/webgpu';
import type { Grade } from '../world/grade.ts';
import { bakeLut, LUT_SIZE } from '../world/grade.ts';
import { clock } from './clock.ts';
import type { FogSource, Sightline } from './fog.ts';
import { backdrop } from './fog.ts';

/** 화면의 크기, 물리 픽셀. 프레임마다 맞춘다 */
export const screenPixels = uniform(new Vector2(1, 1));

/** 7번 읽는 가우시안. step은 한 칸의 화면 픽셀 수 */
const WEIGHTS = [0.196, 0.175, 0.124, 0.07, 0.033];
const spread = (map: TextureNode, axis: Node<'vec2'>): Node<'vec4'> =>
  Fn(() => {
    const at = (n: number) => map.sample(screenUV.add(axis.mul(n))) as unknown as Node<'vec4'>;
    const sum = at(0)
      .mul(WEIGHTS[0] ?? 0)
      .toVar();
    WEIGHTS.slice(1).forEach((w, i) => {
      sum.addAssign(
        at(i + 1)
          .add(at(-i - 1))
          .mul(w),
      );
    });
    return sum;
  })() as Node<'vec4'>;

/** node를 작은 버퍼에 그리고 가로세로로 흐린다 */
export function blurred(node: Node<'vec4'>, scale: number, step: number): TextureNode {
  const options = { resolutionScale: scale, depthBuffer: false };
  const small = rtt(node, null, null, options);
  const across = rtt(spread(small, vec2(step, 0).div(screenPixels)), null, null, options);
  return rtt(spread(across, vec2(0, step).div(screenPixels)), null, null, options);
}

/** 초점에서 이만큼 떨어진 곳부터, 이만큼에서 다 흐려진다, m */
const FAR = [8, 24] as const;
const NEAR = [2.6, 4.2] as const;
/** 이 z보다 앞에 선 것만 앞쪽으로 흐려진다. 주인공이 집 뒤로 멀어져도 집은 또렷하다 */
const FRONT = [2.6, 3.6] as const;

/**
 * 심도. 초점은 늘 주인공이다. 흐린 층은 자기 색만 모아서 흐린다:
 * 앞의 또렷한 사람 색이 뒤의 흐린 벽에 번지면 후광처럼 보인다.
 */
export function focusOn({ there }: Sightline, focusZ: Node<'float'>) {
  const away = focusZ.sub(there.z);
  const behind = smoothstep(FAR[0], FAR[1], away).mul(backdrop(there.z, 0));
  // 발밑에서 이어지는 바닥은 또렷하게 둔다. 흐려지는 것은 앞에 선 기둥과 전선이다
  const before = smoothstep(NEAR[0], NEAR[1], away.negate())
    .mul(smoothstep(FRONT[0], FRONT[1], there.z))
    .mul(smoothstep(0.3, 1.2, there.y));
  return { behind, before };
}

export function depthOfField(
  seen: TextureNode,
  far: TextureNode,
  near: TextureNode,
  behind: Node<'float'>,
): Node<'vec4'> {
  const [f, n] = [far as unknown as Node<'vec4'>, near as unknown as Node<'vec4'>];
  const sharp = seen as unknown as Node<'vec4'>;
  const back = f.rgb.div(max(f.a, 1e-3));
  const front = n.rgb.div(max(n.a, 1e-3));
  const deep = mix(sharp.rgb, back, behind.mul(1.6).min(1));
  // 두 배로 키우면 윤곽 안쪽은 모두 흐린 색이 되고 바깥으로만 옅어진다. 칼로 자른 선이 남지 않는다
  return vec4(mix(deep, front, n.a.mul(2).min(1)), sharp.a);
}

const STEPS = 20;
/** 빛줄기의 세기 */
const RAYS = 1.5;

/** 해나 달이 지붕과 간판 사이로 긋는 빛줄기 */
export class Rays {
  readonly #light: DirectionalLight;
  readonly #map: ReturnType<typeof texture>;
  /** 빛과 눈길에 모두 직각인 방향. 이 방향으로 나눠야 빛줄기가 겹쳐 뭉개지지 않는다 */
  readonly #across: Vector3;

  constructor(light: DirectionalLight, from: Vector3) {
    this.#light = light;
    this.#across = from
      .clone()
      .cross(new Vector3(0, 0, 1))
      .normalize();
    // 그림자 지도는 첫 프레임에야 생긴다. 그때까지 끼워 둘 빈 지도
    const blank = new DepthTexture(1, 1);
    blank.compareFunction = LessEqualCompare;
    this.#map = texture(blank);
  }

  update(): void {
    const drawn = this.#light.shadow.map?.depthTexture;
    if (drawn && this.#map.value !== drawn) this.#map.value = drawn;
  }

  /** 눈길이 지나는 공기 가운데 빛이 드는 만큼, 0..1쯤 */
  along({ eye, far, way }: Sightline, { density, from, rays = 1 }: FogSource): Node<'vec4'> {
    const start = float(from).sub(eye.z).div(way.z).max(0).toVar();
    const length = far.sub(start).clamp(0, 34).toVar();
    const noise = interleavedGradientNoise(screenCoordinate.xy);
    const toShadow = lightShadowMatrix(this.#light);
    const lit = float(0).toVar();
    Loop(STEPS, ({ i }) => {
      const at = eye.add(way.mul(start.add(length.mul(float(i).add(noise).div(STEPS)))));
      const p = toShadow.mul(vec4(at, 1));
      const c = p.xyz.div(p.w).toVar();
      const inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1));
      const open = this.#map.sample(vec2(c.x, c.y.oneMinus())).compare(c.z) as unknown as Node<'vec4'>;
      // 부서진 지붕과 구름 사이로 든 빛: 굵기가 다른 줄기로 갈라지고 아주 천천히 흐른다
      const u = at.dot(vec3(this.#across)).add(clock.mul(0.03));
      const gap = sin(u.mul(2.1)).add(sin(u.mul(5.3).add(1.7)).mul(0.55));
      lit.addAssign(select(inside, open.r, float(0)).mul(smoothstep(0.15, 0.75, gap).mul(0.88).add(0.12)));
    });
    const amount = lit
      .div(STEPS)
      .mul(length)
      .mul(density * RAYS * rays);
    // 원경판 앞의 공기는 끝이 없어 빛이 끝없이 쌓인다. 도시가 지워지지 않게 줄인다
    return vec4(
      vec3(
        amount
          .negate()
          .exp()
          .oneMinus()
          .mul(backdrop(eye.z.add(way.z.mul(far)), 0.2)),
      ),
      1,
    );
  }
}

/** 색 보정표. 입력과 출력 모두 화면에 나갈 색(sRGB) */
export function graded(color: Node<'vec4'>, grade: Grade): Node<'vec4'> {
  const lut = new Data3DTexture(bakeLut(grade), LUT_SIZE, LUT_SIZE, LUT_SIZE);
  lut.minFilter = lut.magFilter = LinearFilter;
  lut.wrapS = lut.wrapT = lut.wrapR = ClampToEdgeWrapping;
  lut.needsUpdate = true;
  const at = color.rgb
    .clamp(0, 1)
    .mul((LUT_SIZE - 1) / LUT_SIZE)
    .add(0.5 / LUT_SIZE);
  return vec4((texture3D(lut, at, 0) as unknown as Node<'vec4'>).rgb, 1);
}

/** 가장자리를 조금 눌러 시선을 가운데의 주인공에게 모은다 */
export const vignette = (): Node<'float'> => {
  const off = screenUV.sub(0.5).mul(vec2(1.15, 1));
  return smoothstep(0.3, 0.78, off.length()).mul(0.42).oneMinus();
};
