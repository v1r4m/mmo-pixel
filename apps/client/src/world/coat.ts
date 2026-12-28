import type { Coatable, Sheet, Stock } from '@caravan/shared';
import type { Texture } from 'three/webgpu';
import { CanvasTexture } from 'three/webgpu';
import type { BakedMaps } from '../engine/textures.ts';
import { loadBakedMaps, tuned } from '../engine/textures.ts';

/** 칠할 수 있는 그림 한 장 */
export interface Skin extends Coatable {
  readonly maps: BakedMaps;
  /** 발광 그림의 픽셀 */
  readonly glow: Sheet;
}

function sheetOf({ image }: Texture): Sheet {
  const { width, height } = image as HTMLImageElement;
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('그림을 읽을 수 없다');
  pen.drawImage(image as HTMLImageElement, 0, 0);
  return pen.getImageData(0, 0, width, height);
}

export async function loadSkin(name: string): Promise<Skin> {
  const [maps, coat] = await Promise.all([
    loadBakedMaps(`camper/${name}`),
    loadBakedMaps(`camper/${name}-coat`),
  ]);
  return { maps, base: sheetOf(maps.a), coat: sheetOf(coat.a), glow: sheetOf(maps.e) };
}

export async function loadStock(): Promise<Stock> {
  const [coats, decals] = await Promise.all([loadBakedMaps('camper/coats'), loadBakedMaps('camper/decals')]);
  return { coats: sheetOf(coats.a), decals: sheetOf(decals.a) };
}

/** 차 한 대가 제 것으로 갖는 그림 한 장. 칠할 때마다 다시 그린다 */
export class Canvas {
  readonly texture: Texture;
  readonly #pen: CanvasRenderingContext2D;

  constructor({ width, height }: Sheet) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error('그림을 그릴 수 없다');
    this.#pen = pen;
    this.texture = tuned(new CanvasTexture(canvas), true);
  }

  draw(pixels: Uint8ClampedArray<ArrayBuffer>): void {
    const { width, height } = this.#pen.canvas;
    this.#pen.putImageData(new ImageData(pixels, width, height), 0, 0);
    this.texture.needsUpdate = true;
  }
}
