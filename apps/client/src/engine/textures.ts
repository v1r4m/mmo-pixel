import { TEXELS_PER_METER } from '@caravan/shared';
import {
  clamp,
  dFdx,
  dFdy,
  float,
  floor,
  fwidth,
  max,
  normalMap,
  sqrt,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node, Texture, UniformNode } from 'three/webgpu';
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardNodeMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three/webgpu';

const loader = new TextureLoader();

/** 구운 텍스처(`assets/baked/<id>_<map>.png`). 셰이더에서는 반드시 `texels()`로 읽는다. */
export async function loadBaked(id: string, map: 'a' | 'n' | 'e'): Promise<Texture> {
  const loaded = await loader.loadAsync(`/baked/${id}_${map}.png`);
  loaded.magFilter = LinearFilter;
  loaded.minFilter = LinearMipmapLinearFilter;
  loaded.anisotropy = 8;
  loaded.wrapS = loaded.wrapT = RepeatWrapping;
  if (map !== 'n') loaded.colorSpace = SRGBColorSpace;
  return loaded;
}

/**
 * 텍셀 안은 단색으로 두고, 텍셀 경계가 화면 픽셀에 걸친 만큼만 섞는다.
 * 정수배로 놓인 면에서는 Nearest와 똑같고, 비스듬한 바닥에서는 모아레와 자글거림이 없다.
 */
export function texels(map: Texture, at: Node<'vec2'> = uv()) {
  const { width, height } = map.image as { width: number; height: number };
  const size = vec2(width, height);
  const p = at.mul(size);
  const seam = floor(p.add(0.5));
  const sharp = seam.add(clamp(p.sub(seam).div(max(fwidth(p), 1e-5)), -0.5, 0.5));
  // 밉맵은 다듬기 전 좌표로 고른다
  return texture(map, sharp.div(size)).grad(dFdx(at), dFdy(at));
}

export interface BakedMaps {
  readonly a: Texture;
  readonly n: Texture;
  readonly e: Texture;
}

export async function loadBakedMaps(id: string): Promise<BakedMaps> {
  const [a, n, e] = await Promise.all([loadBaked(id, 'a'), loadBaked(id, 'n'), loadBaked(id, 'e')]);
  return { a, n, e };
}

/** 구운 재질. uv는 미터 단위다(`metricUv` 참고): 어떤 크기의 면에 입혀도 32텍셀 = 1m */
export function bakedMaterial(
  maps: BakedMaps,
  options: { glow?: number | UniformNode<'float', number> } = {},
): MeshStandardNodeMaterial {
  const { width, height } = maps.a.image as { width: number; height: number };
  const at = uv().mul(vec2(TEXELS_PER_METER / width, TEXELS_PER_METER / height));
  const color = texels(maps.a, at);
  const surface = texels(maps.n, at);
  const xy = surface.rg.mul(2).sub(1);
  const z = sqrt(max(float(1).sub(xy.dot(xy)), 0.05));
  const material = new MeshStandardNodeMaterial({ alphaTest: 0.5, metalness: 0 });
  material.colorNode = color;
  material.normalNode = normalMap(vec3(surface.rg, z.mul(0.5).add(0.5)));
  material.roughnessNode = surface.b;
  material.emissiveNode = texels(maps.e, at).rgb.mul(options.glow ?? 1);
  return material;
}
