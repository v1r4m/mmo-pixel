import type { Texture } from 'three/webgpu';
import {
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three/webgpu';

const loader = new TextureLoader();

/** 구운 텍스처(`assets/baked/<id>_<map>.png`). 확대는 텍셀 그대로, 축소는 밉맵. */
export async function loadBaked(id: string, map: 'a' | 'n' | 'e'): Promise<Texture> {
  const texture = await loader.loadAsync(`/baked/${id}_${map}.png`);
  texture.magFilter = NearestFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  if (map !== 'n') texture.colorSpace = SRGBColorSpace;
  return texture;
}
