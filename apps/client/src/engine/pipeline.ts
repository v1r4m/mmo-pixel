import { diffuseColor, emissive, max, mrt, normalWorld, output, pass, renderOutput, vec4 } from 'three/tsl';
import type { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { NoToneMapping, RenderPipeline, SRGBColorSpace } from 'three/webgpu';
import type { View } from './params.ts';

/**
 * 장면을 버퍼로 나눠 그리고 마지막 그림을 만든다.
 * albedo·normal·light는 아트 게이트가 문제의 원인을 가를 때 쓰는 점검용 보기다.
 */
export function createPipeline(
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  view: View,
): RenderPipeline {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  if (view === 'final') {
    scenePass.setMRT(mrt({ output, emissive }));
    pipeline.outputNode = scenePass.getTextureNode('output');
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
