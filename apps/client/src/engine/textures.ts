import { TEXELS_PER_METER } from '@caravan/shared';
import {
  clamp,
  context,
  dFdx,
  dFdy,
  float,
  floor,
  fwidth,
  max,
  normalMap,
  positionView,
  positionWorld,
  select,
  sqrt,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node, NodeMaterial, Texture, UniformNode } from 'three/webgpu';
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardNodeMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from 'three/webgpu';

const loader = new TextureLoader();

/** 구운 텍스처(`assets/baked/<id>_<map>.png`). 셰이더에서는 반드시 `texels()`로 읽는다. */
export async function loadBaked(id: string, map: 'a' | 'n' | 'e'): Promise<Texture> {
  return tuned(await loader.loadAsync(`/baked/${id}_${map}.png`), map !== 'n');
}

/** `texels()`로 읽을 텍스처의 설정. colored는 색을 담은 것 */
export function tuned(map: Texture, colored: boolean): Texture {
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = 8;
  map.wrapS = map.wrapT = RepeatWrapping;
  if (colored) map.colorSpace = SRGBColorSpace;
  return map;
}

const sizes = new Map<string, UniformNode<'vec2', Vector2>>();
/** 크기를 코드에 숫자로 적으면 그림마다 셰이더가 달라져 처음 켤 때 몇 배로 오래 만든다. 값으로 넘긴다 */
function sized(w: number, h: number): UniformNode<'vec2', Vector2> {
  const key = `${w}/${h}`;
  const made = sizes.get(key) ?? uniform(new Vector2(w, h));
  sizes.set(key, made);
  return made;
}

/**
 * 텍셀 안은 단색으로 두고, 텍셀 경계가 화면 픽셀에 걸친 만큼만 섞는다.
 * 정수배로 놓인 면에서는 Nearest와 똑같고, 비스듬한 바닥에서는 모아레와 자글거림이 없다.
 */
export function texels(map: Texture, at: Node<'vec2'> = uv()) {
  const { width, height } = map.image as { width: number; height: number };
  const size = sized(width, height);
  const p = at.mul(size);
  const seam = floor(p.add(0.5));
  const sharp = seam.add(clamp(p.sub(seam).div(max(fwidth(p), 1e-5)), -0.5, 0.5));
  // 밉맵은 다듬기 전 좌표로 고른다
  return texture(map, sharp.div(size)).grad(dFdx(at), dFdy(at));
}

/**
 * 빛과 그림자를 텍셀 가운데에서 한 번만 잰다. 텍셀 하나는 한 밝기를 갖고, 그림자는 텍셀 크기로 끊긴다.
 * @param at 미터 단위 uv
 */
export function texelLit(material: NodeMaterial, at: Node<'vec2'> = uv()): void {
  const p = at.mul(TEXELS_PER_METER);
  const toCenter = floor(p).add(0.5).sub(p);
  // 텍셀 가운데까지 몇 화면 픽셀인지 구해 그만큼 자리를 옮긴다. 기울어진 면에서도 맞다
  const [dx, dy] = [dFdx(p), dFdy(p)];
  const det = dx.x.mul(dy.y).sub(dx.y.mul(dy.x));
  const safe = select(det.abs().lessThan(1e-6), float(1e6), det);
  const step = vec2(
    toCenter.x.mul(dy.y).sub(toCenter.y.mul(dy.x)),
    toCenter.y.mul(dx.x).sub(toCenter.x.mul(dx.y)),
  ).div(safe);
  const move = (v: Node<'vec3'>): Node<'vec3'> => v.add(dFdx(v).mul(step.x)).add(dFdy(v).mul(step.y));
  material.receivedShadowPositionNode = move(positionWorld);
  material.contextNode = context({ positionView: move(positionView) }) as NodeMaterial['contextNode'];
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
  const at = uv().mul(sized(TEXELS_PER_METER / width, TEXELS_PER_METER / height));
  const color = texels(maps.a, at);
  const surface = texels(maps.n, at);
  const xy = surface.rg.mul(2).sub(1);
  const z = sqrt(max(float(1).sub(xy.dot(xy)), 0.05));
  const material = new MeshStandardNodeMaterial({ alphaTest: 0.5, metalness: 0 });
  material.colorNode = color;
  material.normalNode = normalMap(vec3(surface.rg, z.mul(0.5).add(0.5)));
  material.roughnessNode = surface.b;
  material.emissiveNode = texels(maps.e, at).rgb.mul(options.glow ?? 1);
  texelLit(material);
  return material;
}
