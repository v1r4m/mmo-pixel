import { TEXELS_PER_METER } from '@caravan/shared';
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  Fn,
  float,
  floor,
  hash,
  max,
  min,
  mix,
  normalView,
  normalWorldGeometry,
  positionWorld,
  reflector,
  select,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Camera, MeshStandardNodeMaterial, Node, Object3D } from 'three/webgpu';
import { Color } from 'three/webgpu';
import { clock } from './clock.ts';
import { SHADOW_ONLY } from './lamps.ts';

/** 물에 비치는 것만 담는 레이어. 인물, 캠핑카, 발광체만 넣는다. (docs/design/02-art-bible.md §5) */
const MIRRORED = 1;

export function mirrored<T extends Object3D>(object: T): T {
  object.traverse((o) => {
    if (!o.layers.isEnabled(SHADOW_ONLY)) o.layers.enable(MIRRORED);
  });
  return object;
}

/** 바닥에 고인 물 한 곳. 타원을 물결로 흩뜨린 모양 */
export interface Puddle {
  readonly x: number;
  readonly z: number;
  /** 반지름, m */
  readonly w: number;
  readonly d: number;
  /** 길게 이어지는 길의 웅덩이: from과 to 사이에서 every미터마다 크기를 바꾸며 되풀이된다 */
  readonly along?: { readonly every: number; readonly from: number; readonly to: number };
}

export interface Wetness {
  /** 물이 비추는 면의 높이. 바닥이 여럿이면 가장 낮은 것 */
  readonly y: number;
  readonly puddles: readonly Puddle[];
  /** 물방울이 떨어지는 자리의 비율, 0..1 */
  readonly drops: number;
}

/** 비친 그림의 한 점: 가로 1텍셀, 깊이 3텍셀. 눕혀 보면 화면에서 정사각형에 가깝다 */
const GRAIN = vec2(1 / TEXELS_PER_METER, 3 / TEXELS_PER_METER);
/** 물방울이 떨어지는 칸, m. 고리는 칸을 넘지 않는다 */
const DROP = 1.4;
const TAPS = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1];

/** 젖은 바닥이 함께 쓰는 거울. 장면을 절반 해상도로 한 번 더 그린다 */
export class Mirror {
  /** 물가의 한 줄과 수면에 어리는 하늘빛 */
  readonly sky = uniform(new Color());
  /** 거울이 꺼지면 하늘만 비치므로 어둡게 한다. 그대로 두면 웅덩이가 파란 판이 된다 */
  readonly #power = uniform(1);
  /** 거울이 없을 때는 등불의 반짝임이 비친 간판을 대신한다 */
  readonly #gloss = uniform(0.9);
  readonly #wet: Wetness;
  readonly #image: ReturnType<typeof reflector>;

  constructor(wet: Wetness) {
    this.#wet = wet;
    this.#image = reflector({ resolutionScale: 0.5 });
    this.#image.target.rotation.x = -Math.PI / 2;
    this.#image.target.position.y = wet.y;
  }

  /** 장면에 넣어야 하는 거울면 */
  get target(): Object3D {
    return this.#image.target;
  }

  /** 0이면 아무것도 그리지 않아 하늘색만 비친다 */
  resolution(scale: number, camera: Camera): void {
    this.#image.reflector.resolutionScale = scale || 0.05;
    this.#power.value = scale ? 1 : 0.4;
    this.#gloss.value = scale ? 0.9 : 0.3;
    const { layers } = this.#image.reflector.getVirtualCamera(camera);
    if (scale) layers.set(MIRRORED);
    else layers.disableAll();
  }

  /** 구운 바닥 재질을 적신다. 거칠기가 낮은 곳일수록 또렷하게 비친다 */
  soak(material: MeshStandardNodeMaterial): void {
    const { colorNode, roughnessNode, normalNode, emissiveNode } = material;
    if (!colorNode || !roughnessNode || !normalNode || !emissiveNode) throw new Error('구운 재질이 아니다');
    const up = normalWorldGeometry.y.greaterThan(0.5);
    const cell = floor(positionWorld.xz.div(GRAIN)).toVar();
    const at = cell.add(0.5).mul(GRAIN).toVar();
    const depth = this.#depth(at).toVar();
    const flooded = depth.greaterThan(0).and(up);
    const rough = roughnessNode as Node<'float'>;
    // 물가의 돌은 물을 먹어 짙고, 물속은 더 짙고 푸르다
    const shore = smoothstep(-0.16, 0, depth).mul(0.35);
    const tint = select(flooded, vec3(0.34, 0.42, 0.5), vec3(shore.oneMinus()));
    material.colorNode = vec4(
      (colorNode as Node<'vec4'>).rgb.mul(select(up, tint, vec3(1))),
      (colorNode as Node<'vec4'>).a,
    );
    material.roughnessNode = select(flooded, this.#gloss, rough);
    material.normalNode = select(flooded, normalView, normalNode as Node<'vec3'>);
    material.emissiveNode = (emissiveNode as Node<'vec3'>).add(
      select(up, this.#shine(cell, at, depth, rough), vec3(0)),
    );
  }

  /** 물의 깊이. 0보다 크면 물속, 아니면 물가까지의 거리에 가깝다 */
  #depth(at: Node<'vec2'>): Node<'float'> {
    const wobble = sin(at.x.mul(2.3).add(at.y.mul(1.7)))
      .mul(0.09)
      .add(sin(at.x.mul(5.9).sub(at.y.mul(4.3))).mul(0.05))
      .add(sin(at.x.mul(13).add(at.y.mul(19))).mul(0.025));
    return this.#wet.puddles.reduce<Node<'float'>>((deepest, { x, z, w, d, along }) => {
      const off = at.sub(vec2(x, z));
      if (!along)
        return max(
          deepest,
          float(1)
            .sub(off.div(vec2(w, d)).length())
            .add(wobble),
        );
      const lap = floor(off.x.div(along.every).add(0.5));
      const size = hash(lap.add(x + 700))
        .mul(0.6)
        .add(0.55);
      const near = vec2(off.x.sub(lap.mul(along.every)), off.y.add(hash(lap.add(x + 900)).sub(0.5)));
      return max(
        deepest,
        select(
          at.x.greaterThan(along.from).and(at.x.lessThan(along.to)),
          float(1)
            .sub(near.div(vec2(w, d).mul(size)).length())
            .add(wobble),
          float(-1),
        ),
      );
    }, float(-1));
  }

  /** 물방울 고리: x는 마루의 밝기, y는 비친 그림을 미는 양 */
  #rings(at: Node<'vec2'>): Node<'vec2'> {
    return Fn(() => {
      const tile = floor(at.div(DROP)).toVar();
      const id = tile.x.add(500).mul(131).add(tile.y.add(500).mul(977)).toVar();
      const beat = clock.div(1.9).add(hash(id)).toVar();
      const turn = id.add(floor(beat).mul(7919)).toVar();
      const age = beat.fract();
      const seat = tile
        .add(
          vec2(hash(turn.add(1)), hash(turn.add(2)))
            .mul(0.3)
            .add(0.35),
        )
        .mul(DROP);
      const gap = at.sub(seat).length().sub(age.mul(0.45)).toVar();
      const falls = hash(turn.add(3)).lessThan(this.#wet.drops);
      const strength = select(falls, age.oneMinus(), float(0));
      const crest = select(gap.abs().lessThan(0.035), strength, float(0));
      const push = select(gap.abs().lessThan(0.12), sin(gap.mul(26)).mul(strength), float(0));
      return vec2(crest, push);
    })() as Node<'vec2'>;
  }

  #shine(cell: Node<'vec2'>, at: Node<'vec2'>, depth: Node<'float'>, rough: Node<'float'>): Node<'vec3'> {
    return Fn(() => {
      const flooded = depth.greaterThan(0);
      const ring = this.#rings(at).toVar();
      // 비가 올 때는 칸을 어긋나게 한 겹 더 깐다. 줄 맞춘 고리는 무늬로 보인다
      if (this.#wet.drops > 0.5) ring.addAssign(this.#rings(at.add(vec2(37.6, 21.1))));
      // 물, 젖은 돌, 마른 돌의 세 단계. 거칠기에는 2텍셀짜리 흔들림이 섞여 있어 그대로 쓰면 잡티가 된다
      const still = select(
        flooded.or(rough.lessThan(0.48)),
        float(1),
        select(rough.lessThan(0.62), float(0.4), float(0)),
      ).toVar();
      const wave = sin(at.y.mul(8).add(at.x.mul(1.1)).add(clock.mul(1.5)))
        .mul(0.6)
        .add(sin(at.y.mul(19).sub(at.x.mul(1.9)).sub(clock.mul(2.2))).mul(0.4));
      // 물결은 비친 그림을 밀 뿐이다. 텍셀 단위로 끊어 도트가 어긋난 것처럼 보이게 한다
      const slide = floor(wave.mul(1.7).add(ring.y.mul(2.5)).mul(still).add(0.5)).div(TEXELS_PER_METER);
      // 위아래로도 밀어야 창살이나 턱 같은 가로줄이 함께 일렁인다
      const heave = floor(
        sin(at.x.mul(4.3).add(at.y.mul(2.6)).sub(clock.mul(1.3)))
          .add(sin(at.x.mul(10.7).sub(at.y.mul(5.1)).add(clock.mul(1.9))).mul(0.7))
          .mul(1)
          .add(ring.y.mul(2))
          .mul(still)
          .add(0.5),
      ).div(TEXELS_PER_METER);
      // 마른 돌일수록 비친 빛이 위아래로 길게 번진다. 가로 4텍셀씩 묶어 흩뜨려야 잡티가 되지 않는다
      const smear = mix(float(0.7), float(0), still).toVar();
      const jitter = hash(floor(cell.x.div(4)).add(5000).add(cell.y.add(5000).mul(10007)))
        .sub(0.5)
        .mul(2 / (TAPS.length - 1))
        .toVar();
      const y = positionWorld.y;
      // 거울면과 높이가 다른 바닥(인도)은 그 차이의 두 배만큼 비친 그림을 옮긴다
      const lift = float(this.#wet.y).sub(y).mul(2);
      const sum = vec3(0).toVar();
      for (const tap of TAPS) {
        const seen = vec3(
          at.x.add(slide).add(jitter.mul(smear).mul(0.35)),
          y.add(lift).add(heave).add(jitter.add(tap).mul(smear)),
          at.y,
        );
        const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(seen, 1));
        const ndc = clip.xy.div(clip.w);
        // 거울 카메라의 그림은 좌우가 뒤집혀 있다
        const uv = vec2(ndc.x.mul(-0.5).add(0.5), ndc.y.mul(-0.5).add(0.5));
        // 번진 빛 속의 가는 관 하나가 점선으로 튀지 않게 밝기를 자른다
        const glow = this.#image.sample(uv).rgb.toVar();
        const peak = max(max(glow.r, glow.g), max(glow.b, 1e-4));
        sum.addAssign(glow.mul(min(mix(float(0.5), float(1.4), still).div(peak), 1)));
      }
      const strength = select(flooded, float(0.54), mix(float(0.1), float(0.42), still));
      const rim = select(
        flooded.and(depth.lessThan(0.03)),
        // 물가의 한 줄은 은은해야 한다. 밝으면 토막 난 점선으로 보인다
        float(0.2),
        select(flooded, float(0.07), float(0)),
      );
      const crest = select(flooded, ring.x, ring.x.mul(still).mul(0.5)).mul(0.45);
      const light = sum.div(TAPS.length).mul(this.#power);
      return light.mul(strength).add(this.sky.mul(rim).mul(this.#power)).add(light.add(0.12).mul(crest));
    })() as Node<'vec3'>;
  }
}
