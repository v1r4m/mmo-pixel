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
  select,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { NoToneMapping, RenderPipeline, SRGBColorSpace } from 'three/webgpu';
import type { FogSource } from './fog.ts';
import { throughFog } from './fog.ts';
import type { View } from './params.ts';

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

/**
 * 장면을 버퍼로 나눠 그리고 마지막 그림을 만든다.
 * albedo·normal·light는 아트 게이트가 문제의 원인을 가를 때 쓰는 점검용 보기다.
 */
export function createPipeline(
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  view: View,
  fog?: FogSource,
): RenderPipeline {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  if (view === 'final') {
    scenePass.setMRT(mrt({ output, emissive }));
    const seen = scenePass.getTextureNode('output');
    // 공기가 없는 장면(텍셀 배율 검사)은 텍스처의 값을 그대로 내보낸다
    pipeline.outputNode = fog
      ? softClip(throughFog(seen, scenePass.getTextureNode('depth'), camera, fog))
      : seen;
    return pipeline;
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
  return pipeline;
}
