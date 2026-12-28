import { TEXELS_PER_METER } from '@caravan/shared';
import {
  bool,
  cameraPosition,
  dot,
  floor,
  max,
  positionWorld,
  uniform,
  uniformArray,
  uv,
  vec2,
} from 'three/tsl';
import type { Node, NodeMaterial } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 텍셀마다 정해진 0..1의 순서. 이 값보다 많이 지우면 그 텍셀이 사라진다. uv는 미터 단위다 */
export function ditherOrder(at: Node<'vec2'> = uv()): Node<'float'> {
  const cell = floor(at.mul(TEXELS_PER_METER)).mod(4);
  return uniformArray<'float'>(BAYER, 'float')
    .element(dot(cell, vec2(1, 4)).toInt())
    .add(0.5)
    .div(16);
}

/** 주인공의 가슴. 걷지 않는 장면에서는 아주 멀리 있다 */
export const heroAt = uniform(new Vector3(0, -1000, 0));

/** 이 안에서는 다 비운다, m. 바깥 가장자리까지 점점 채운다 */
const CLEAR = { inner: 1.15, outer: 1.7 };

/** 주인공을 가리는 전경물은 그 둘레만 디더로 비운다. (docs/design/02-art-bible.md §7) */
export function seeThrough(material: NodeMaterial): void {
  // 눈에서 이 텍셀을 지나는 선이 주인공이 선 평면에 닿는 곳
  const reach = cameraPosition.z.sub(heroAt.z).div(max(cameraPosition.z.sub(positionWorld.z), 0.1));
  const hit = cameraPosition.xy.add(positionWorld.xy.sub(cameraPosition.xy).mul(reach));
  // 사람처럼 세로로 길게. 곁에 섰을 뿐인 기둥은 뜯지 않는다
  const off = hit.sub(heroAt.xy).mul(vec2(1.6, 1)).length();
  const gone = off
    .sub(CLEAR.outer)
    .div(CLEAR.inner - CLEAR.outer)
    .clamp(0, 1);
  // 그림자는 비우지 않는다. 광원에서 보면 cameraPosition이 눈이 아니다
  material.maskShadowNode = bool(true);
  material.maskNode = positionWorld.z
    .lessThan(heroAt.z)
    .or(gone.lessThanEqual(ditherOrder(positionWorld.xy.add(0.01))));
}
