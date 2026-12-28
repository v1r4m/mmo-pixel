import { Color } from 'three/webgpu';

/** 지역 × 시간대의 색 보정. LUT 하나로 구워진다. (docs/design/02-art-bible.md §5) */
export interface Grade {
  /** 어두운 곳이 띠는 색과 바닥 밝기. 완전한 검정은 이 색이 된다 */
  readonly shade: Color;
  /** 밝은 곳에 곱하는 색 */
  readonly shine: Color;
  readonly saturation: number;
  readonly contrast: number;
}

const grade = (shade: number, shine: number, saturation: number, contrast: number): Grade => ({
  shade: new Color(shade),
  shine: new Color(shine),
  saturation,
  contrast,
});

/** 물네온 거리. 밤은 남색 바닥과 따뜻한 창, 노을은 자주, 낮은 물 빠진 하늘색 */
export const GRADES = {
  night: grade(0x0b0f29, 0xfff4e6, 1.06, 0.16),
  dawn: grade(0x1c1a34, 0xffeedd, 0.98, 0.08),
  day: grade(0x1a2036, 0xfff8ec, 0.96, 0.1),
  dusk: grade(0x20142e, 0xffeedc, 1.05, 0.12),
} as const;

export function blendGrade(a: Grade, b: Grade, f: number): Grade {
  const mix = (p: number, q: number): number => p + (q - p) * f;
  return {
    shade: a.shade.clone().lerp(b.shade, f),
    shine: a.shine.clone().lerp(b.shine, f),
    saturation: mix(a.saturation, b.saturation),
    contrast: mix(a.contrast, b.contrast),
  };
}

type Rgb = [r: number, g: number, b: number];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** 화면에 나갈 색(sRGB, 0..1) 하나를 보정한다 */
export function applyGrade(input: Rgb, { shade, shine, saturation, contrast }: Grade): Rgb {
  const luma = input[0] * 0.3 + input[1] * 0.59 + input[2] * 0.11;
  const [dark, light] = [shade.clone().convertLinearToSRGB(), shine.clone().convertLinearToSRGB()];
  const deep = (1 - luma) ** 4;
  const bright = luma ** 2;
  const channel = (v: number, floor: number, top: number): number => {
    const vivid = clamp(luma + (v - luma) * saturation);
    // 양 끝은 두고 가운데만 기울인다. 네온과 어둠이 뭉개지지 않는다
    const steep = vivid + (vivid - 0.45) * contrast * 4 * vivid * (1 - vivid);
    const lifted = steep + floor * deep * (1 - steep);
    return clamp(lifted * (1 + (top - 1) * bright));
  };
  return [
    channel(input[0], dark.r, light.r),
    channel(input[1], dark.g, light.g),
    channel(input[2], dark.b, light.b),
  ];
}

export const LUT_SIZE = 24;

/** RGBA 바이트. r이 가장 빨리 돈다 */
export function bakeLut(g: Grade): Uint8Array {
  const data = new Uint8Array(LUT_SIZE ** 3 * 4);
  const top = LUT_SIZE - 1;
  let i = 0;
  for (let b = 0; b < LUT_SIZE; b++)
    for (let gr = 0; gr < LUT_SIZE; gr++)
      for (let r = 0; r < LUT_SIZE; r++) {
        for (const v of applyGrade([r / top, gr / top, b / top], g)) data[i++] = Math.round(v * 255);
        data[i++] = 255;
      }
  return data;
}
