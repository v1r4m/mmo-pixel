import type { PixelBuf } from './pixelcore.ts';
import type { Image } from './png.ts';

export interface MapOptions {
  /** z 1바이트 차이를 몇 텍셀 높이로 볼지. 0이면 이음매 노멀을 만들지 않는다 */
  relief?: number;
  /** 반복 텍스처: 가장자리의 높이 차이를 반대편과 잰다 */
  wrap?: boolean;
}

export interface Maps {
  /** 빛 없는 색. sRGB. 알파는 0 또는 255 */
  albedo: Image;
  /** R, G = 접선 공간 노멀의 x, y(+y가 위). B = 거칠기. 노멀의 z는 셰이더에서 되살린다 */
  normal: Image;
  /** 색 × 발광. sRGB */
  emissive: Image;
}

export const DEFAULT_RELIEF = 0.25;

/** pixelcore의 재질 요철은 z ±6바이트다. 그보다 큰 차이는 다른 물체의 경계이므로 경사로 보지 않는다 */
const MAX_RELIEF_STEP = 12;

export const DEFAULT_ROUGHNESS = 0.85;

/** 텍셀마다 거칠기 1바이트 */
export const createRoughness = (w: number, h: number): Uint8Array =>
  new Uint8Array(w * h).fill(Math.round(DEFAULT_ROUGHNESS * 255));

/** 텍셀마다 발광색 RGB. 검정이면 색 × 발광을 쓴다 */
export const createLight = (w: number, h: number): Uint8Array => new Uint8Array(w * h * 3);

/** PixelBuf 하나에서 `_a`, `_n`, `_e` 세 장을 뽑는다. */
export function extractMaps(
  pb: PixelBuf,
  { relief = DEFAULT_RELIEF, wrap = false }: MapOptions = {},
  rough: Uint8Array = createRoughness(pb.w, pb.h),
  light: Uint8Array = createLight(pb.w, pb.h),
): Maps {
  const { w, h, albedo: color, aux } = pb;
  const image = (): Image => ({ w, h, data: new Uint8Array(w * h * 4) });
  const albedo = image();
  const normal = image();
  const emissive = image();

  /** 이웃이 여기보다 얼마나 앞으로 나왔는지(바이트). 비었거나 다른 물체면 0 */
  const rise = (x: number, y: number, z: number): number => {
    if (wrap) {
      x = (x + w) % w;
      y = (y + h) % h;
    } else if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    const there = aux[(y * w + x) * 4] ?? 0;
    const d = z - there;
    return there === 0 || Math.abs(d) > MAX_RELIEF_STEP ? 0 : d;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const z = aux[i] ?? 0;
      normal.data.set([128, 128, rough[i / 4] ?? 0, 255], i);
      emissive.data[i + 3] = 255;
      if (z === 0) continue;

      const glow = (aux[i + 1] ?? 0) / 255;
      const l = (i / 4) * 3;
      const own = (light[l] ?? 0) + (light[l + 1] ?? 0) + (light[l + 2] ?? 0) > 0;
      for (let c = 0; c < 3; c++) {
        const v = color[i + c] ?? 0;
        albedo.data[i + c] = v;
        emissive.data[i + c] = own ? (light[l + c] ?? 0) : Math.round(v * glow);
      }
      albedo.data[i + 3] = 255;

      // 형태가 준 기울기에 요철의 경사를 더한다
      const fx = ((aux[i + 2] ?? 128) - 128) / 127;
      const fy = ((aux[i + 3] ?? 128) - 128) / 127;
      const fz = Math.sqrt(Math.max(0.05, 1 - fx * fx - fy * fy));
      const nx = fx / fz - ((rise(x + 1, y, z) - rise(x - 1, y, z)) / 2) * relief;
      const ny = fy / fz - ((rise(x, y + 1, z) - rise(x, y - 1, z)) / 2) * relief;
      const k = 127 / Math.hypot(nx, ny, 1);
      normal.data[i] = Math.round(nx * k) + 128;
      normal.data[i + 1] = Math.round(-ny * k) + 128;
    }
  }
  return { albedo, normal, emissive };
}
