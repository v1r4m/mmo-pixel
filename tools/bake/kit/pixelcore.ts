/**
 * vendor/pixelcore로 들어가는 유일한 입구. 원본은 타입 없는 JS라서 쓰는 호출만 여기에 타입을 적는다.
 * 호출 설명서: node vendor/pixelcore/scripts/ref.mjs api <호출> --all
 */
import { join } from 'node:path';

export const ENGINE_DIR = join(import.meta.dirname, '../../../vendor/pixelcore/assets/engine');

declare const opaque: unique symbol;
export type Shape = { readonly [opaque]: 'shape' };
export type Form = { readonly [opaque]: 'form' };
export type Pattern = { readonly [opaque]: 'pattern' };
/** 어두운 색 → 밝은 색, 0xRRGGBB */
export type Ramp = readonly number[];

export interface PixelBuf {
  readonly w: number;
  readonly h: number;
  /** r, g, b, occluder */
  readonly albedo: Uint8Array;
  /** z(0 = 빈 칸, 작을수록 앞), 발광, 노멀 x, 노멀 y(+는 아래). 노멀은 128이 0 */
  readonly aux: Uint8Array;
  brush(b: { z?: number; emis?: number; nx?: number; ny?: number; occ?: number; ztest?: boolean }): PixelBuf;
  put(x: number, y: number, color: number): void;
  rect(x: number, y: number, w: number, h: number, color: number): void;
  has(x: number, y: number): boolean;
}

export interface Material {
  ramp: Ramp;
  body?: number;
  pattern?: Pattern;
  wear?: number;
  emis?: number;
}

/** 살아 있는 것을 그리는 붓. 김 같은 덩어리를 네모 조각으로 넘겨받는다 */
export interface Batch {
  style(style: unknown): Batch;
  resetStyle(): Batch;
  rectAt(x: number, y: number, w: number, h: number, color: number, cx: number, cy: number): void;
}

export interface Life {
  add(kit: unknown): unknown;
  update(dt: number, camera: { x: number; y: number }): void;
  draw(batch: Batch, pass: number, camera: { x: number; y: number }): void;
}

interface Lobes {
  createLobes(options: Record<string, unknown>): unknown;
}

interface Rise {
  rise(options: Record<string, unknown>): unknown;
}

interface Core {
  createLife(options: { loop: number }): Life;
  setFrame(w: number, h: number): unknown;
  resetMaterials(): void;
  PixelBuf: new (w: number, h: number) => PixelBuf;
  rampFrom(anchors: readonly number[], steps: number): Ramp;
  shapeRect(x: number, y: number, w: number, h: number): Shape;
  formFlat(): Form;
  patternOf(kind: string, options?: Record<string, unknown>): Pattern;
  patternSum(...patterns: Pattern[]): Pattern;
  paintSurface(
    pb: PixelBuf,
    shape: Shape,
    form: Form,
    material: Material,
    options?: { z?: number; ztest?: boolean; origin?: readonly [number, number] },
  ): number;
}

// 경로를 변수로 두어 타입 검사가 원본 JS를 따라가지 않게 한다
const load = async <T>(file: string): Promise<T> => (await import(join(ENGINE_DIR, file))) as T;

export type Pixelcore = Core & Lobes & Rise;

export const px: Pixelcore = {
  ...(await load<Core>('pixelcore.js')),
  ...(await load<Lobes>('lobes.js')),
  ...(await load<Rise>('lobes/rise.js')),
};
