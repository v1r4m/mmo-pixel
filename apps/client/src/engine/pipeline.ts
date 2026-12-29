import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import {
  diffuseColor,
  emissive,
  Fn,
  float,
  max,
  mix,
  mrt,
  normalWorld,
  output,
  pass,
  renderOutput,
  rtt,
  select,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import {
  BlendMode,
  MaterialBlending,
  NearestFilter,
  NoToneMapping,
  RenderPipeline,
  SRGBColorSpace,
} from 'three/webgpu';
import type { Air } from '../world/air.ts';
import type { FogSource } from './fog.ts';
import { inFn, lampHaze, sightline, veilAt } from './fog.ts';
import type { Lens } from './lens.ts';
import type { View } from './params.ts';
import { blurred, depthOfField, focusOn, graded, Rays, screenPixels, vignette } from './post.ts';
import type { Quality } from './quality.ts';

/** 이 밝기부터 누른다 */
const KNEE = 0.7;
/**
 * 넘치는 밝기를 1 아래로 부드럽게 눌러 담는다. 채널마다 따로 누르면 호박색 창이 레몬색이 되고,
 * 함께 누르면 무늬 없는 주황 판이 된다. 둘의 가운데를 쓴다.
 */
const softClip = (color: Node<'vec4'>): Node<'vec4'> =>
  Fn(() => {
    const c = color.toVar();
    const room = 1 - KNEE;
    const hold = (v: Node<'float'>): Node<'float'> =>
      select(v.lessThan(KNEE), v, float(KNEE).add(v.sub(KNEE).div(-room).exp().oneMinus().mul(room)));
    const peak = max(max(c.r, c.g), max(c.b, 1e-4)).toVar();
    const together = c.rgb.mul(hold(peak).div(peak));
    return vec4(mix(together, vec3(hold(c.r), hold(c.g), hold(c.b)), 0.5), c.a);
  })() as Node<'vec4'>;

/** 블룸. 화면 전체가 아니라 발광 버퍼에만 건다 */
const BLOOM = { strength: 0.55, radius: 0.55, threshold: 0.22 };

export interface Atmosphere {
  readonly fog: FogSource;
  readonly air: Air;
}

export interface Picture {
  render(lens: Lens, width: number, height: number): void;
  dispose(): void;
}

/**
 * 장면을 버퍼로 나눠 그리고 마지막 그림을 만든다.
 * 순서: 장면 → 심도 → 안개와 빛줄기 → 블룸 → 비네팅 → 밝기 누르기 → LUT.
 * albedo·normal·light는 아트 게이트가 문제의 원인을 가를 때 쓰는 점검용 보기다.
 */
export function createPicture(
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  view: View,
  quality: Quality,
  around?: Atmosphere,
): Picture {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const focusZ = uniform(0);
  let rays: Rays | undefined;
  const picture: Picture = {
    render(lens, width, height) {
      screenPixels.value.set(width, height);
      focusZ.value = lens.focus.z;
      if (quality.tiny) scenePass.setResolutionScale(1 / lens.scale);
      rays?.update();
      pipeline.render();
    },
    dispose() {
      pipeline.dispose();
      scenePass.dispose();
    },
  };
  // 작게 그린 그림은 정수배로 늘린다. 섞으면 도트가 뭉개진다
  const { texture } = scenePass.renderTarget;
  texture.minFilter = texture.magFilter = NearestFilter;

  if (view === 'final') {
    const targets = mrt({ output, emissive });
    // 비와 김이 뒤에 있는 간판의 빛을 지우지 않게 발광 버퍼도 재질대로 섞는다
    targets.setBlendMode('emissive', new BlendMode(MaterialBlending));
    scenePass.setMRT(targets);
    const seen = scenePass.getTextureNode('output');
    // 두 버퍼가 처음부터 다 있어야 한다. 나중에 생기면 첫 장에 만든 재질을 모두 버리고 다시 만든다
    const emitted = scenePass.getTextureNode('emissive') as unknown as Node<'vec4'>;
    if (!around) {
      // 공기가 없는 장면(텍셀 배율 검사)은 텍스처의 값을 그대로 내보낸다
      pipeline.outputNode = seen;
      return picture;
    }
    const { fog, air } = around;
    const depth = scenePass.getTextureNode('depth');
    const line = () => sightline(depth, camera);
    const color = seen as unknown as Node<'vec4'>;

    const farLayer = inFn(() => {
      const { behind } = focusOn(line(), focusZ);
      return vec4(color.rgb.mul(behind), behind);
    });
    const nearLayer = inFn(() => {
      const { before } = focusOn(line(), focusZ);
      return vec4(color.rgb.mul(before), before);
    });
    const far = blurred(farLayer, 0.5, 2);
    const near = blurred(nearLayer, 0.25, 4);
    const haze = rtt(
      inFn(() => vec4(lampHaze(line(), fog), 1)),
      null,
      null,
      { resolutionScale: 0.5, depthBuffer: false },
    );
    // 안개에 잠긴 간판은 그만큼 덜 번진다
    const glow = inFn(() => {
      return vec4(emitted.rgb.min(1.5).mul(veilAt(line(), fog).oneMinus()), 1);
    });
    const halo = bloom(glow, BLOOM.strength, BLOOM.radius, BLOOM.threshold).setResolutionScale(0.25);
    let beams: Node<'vec3'> | undefined;
    // 세기가 0이면 만들지 않는다: 보이지 않아도 20번씩 그림자를 읽는다
    if (quality.rays && fog.rays !== 0) {
      const source = new Rays(air.key, air.now.from);
      rays = source;
      const drawn = blurred(
        inFn(() => source.along(line(), fog)),
        0.25,
        4,
      ) as unknown as Node<'vec4'>;
      beams = drawn.rgb
        .mul(uniform(air.now.key))
        .mul(uniform(Math.min(1, air.now.power) * 0.75 * (1 - air.now.cover * 0.8)));
    }

    pipeline.outputColorTransform = false;
    pipeline.outputNode = inFn(() => {
      const at = line();
      const { behind } = focusOn(at, focusZ);
      const clear = depthOfField(seen, far, near, behind);
      const lit = mix(clear.rgb, uniform(fog.color), veilAt(at, fog)).toVar();
      lit.addAssign((haze as unknown as Node<'vec4'>).rgb);
      if (beams) lit.addAssign(beams);
      lit.addAssign((halo as unknown as Node<'vec4'>).rgb);
      const held = softClip(vec4(lit.mul(vignette()), 1));
      return graded(
        renderOutput(held, NoToneMapping, SRGBColorSpace) as unknown as Node<'vec4'>,
        air.now.grade,
      );
    });
    return picture;
  }

  scenePass.setMRT(mrt({ output, emissive, albedo: diffuseColor, normal: vec4(normalWorld, 1) }));
  const buffer = (name: string) => scenePass.getTextureNode(name).rgb;
  // 톤 매핑 없이 있는 그대로 본다
  const plain = (color: ReturnType<typeof buffer>) =>
    renderOutput(vec4(color, 1), NoToneMapping, SRGBColorSpace);
  pipeline.outputColorTransform = false;
  if (view === 'albedo') pipeline.outputNode = plain(buffer('albedo'));
  else if (view === 'normal') pipeline.outputNode = vec4(buffer('normal').mul(0.5).add(0.5), 1);
  // 표면 색을 나눠 빛만 남긴다. 스스로 내는 빛은 뺀다
  else
    pipeline.outputNode = plain(
      buffer('output')
        .sub(buffer('emissive'))
        .div(max(buffer('albedo'), 0.02)),
    );
  return picture;
}
