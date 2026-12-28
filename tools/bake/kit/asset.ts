import type { MapOptions, Maps } from './maps.ts';
import { createLight, createRoughness, extractMaps } from './maps.ts';
import type { PixelBuf } from './pixelcore.ts';
import { px } from './pixelcore.ts';

export interface Asset {
  /** 출력 경로: assets/baked/<id>_a.png */
  id: string;
  size: readonly [w: number, h: number];
  maps?: MapOptions;
  /** rough는 텍셀마다 거칠기, light는 텍셀마다 발광색 RGB. 건드리지 않으면 기본값 */
  paint(pb: PixelBuf, rough: Uint8Array, light: Uint8Array): void;
}

/** `*.bake.ts` 파일은 이것으로 만든 에셋(또는 배열)을 default로 내보낸다. */
export function defineAsset(asset: Asset): Asset {
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)+$/.test(asset.id)) throw new Error(`에셋 id 형식 오류: ${asset.id}`);
  return asset;
}

export function paintAsset(asset: Asset): Maps {
  // 엔진의 전역 상태를 되돌려, 굽는 순서가 결과를 바꾸지 못하게 한다.
  // 프레임 360은 pixelcore의 기준 크기라 S.px(n)이 n텍셀이 된다
  px.setFrame(640, 360);
  px.resetMaterials();
  const pb = new px.PixelBuf(...asset.size);
  const rough = createRoughness(...asset.size);
  const light = createLight(...asset.size);
  asset.paint(pb, rough, light);
  return extractMaps(pb, asset.maps, rough, light);
}
