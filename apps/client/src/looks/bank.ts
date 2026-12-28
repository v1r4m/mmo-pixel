import type { Look } from '@caravan/shared';
import {
  DataArrayTexture,
  DataTexture,
  NearestFilter,
  RGBAFormat,
  RGFormat,
  SRGBColorSpace,
} from 'three/webgpu';
import { cutOf, PALETTE_SIZE, SHEET } from './sheet.ts';
import { DEFAULT_LOOKS } from './wardrobe.ts';
import type { BakeReply, BakeRequest } from './worker.ts';

/** 그릴 때 읽는 자리. 다 구워지기 전에는 공용 실루엣(0, 0)을 가리킨다 */
export interface Worn {
  layer: number;
  row: number;
}

const LAYER_BYTES = SHEET.w * SHEET.h * 2;
const ROW_BYTES = PALETTE_SIZE * 4;
/** 실루엣의 색. 밤의 그림자색이라 덜 구워진 사람이 튀지 않는다 */
const SILHOUETTE = [0x2a, 0x2e, 0x4c, 255];

/** 외형을 구워 텍스처 배열과 팔레트에 채운다. 층은 재단마다, 줄은 외형마다 하나 */
export class LookBank {
  readonly sheets: DataArrayTexture;
  readonly palettes: DataTexture;
  /** 재단마다 굽는 데 걸린 시간, ms. 저장된 것을 읽었으면 없다 */
  readonly bakedMs: number[] = [];

  readonly #worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  readonly #waiting = new Map<number, (reply: BakeReply) => void>();
  readonly #layers = new Map<string, { index: number; ready: Promise<void> }>();
  readonly #worn = new Map<string, { worn: Worn; ready: Promise<void> }>();
  readonly #capacity: number;
  #sent = 0;

  /** capacity: 한 번에 담는 재단 수(1층 1MB). 외형은 네 배까지 */
  constructor(capacity: number) {
    this.#capacity = capacity;
    this.sheets = new DataArrayTexture(
      new Uint8Array(LAYER_BYTES * (capacity + 1)),
      SHEET.w,
      SHEET.h,
      capacity + 1,
    );
    this.sheets.format = RGFormat;
    this.palettes = new DataTexture(
      new Uint8Array(ROW_BYTES * (capacity * 4 + 1)),
      PALETTE_SIZE,
      capacity * 4 + 1,
      RGBAFormat,
    );
    this.palettes.colorSpace = SRGBColorSpace;
    for (const map of [this.sheets, this.palettes]) {
      map.magFilter = map.minFilter = NearestFilter;
      map.unpackAlignment = 1;
      map.needsUpdate = true;
    }
    this.#worker.onmessage = ({ data }: MessageEvent<BakeReply>) => {
      this.#waiting.get(data.id)?.(data);
      this.#waiting.delete(data.id);
    };
    const [plain] = DEFAULT_LOOKS;
    if (plain) this.#ask(plain, 0).then(() => this.#paint(0, SILHOUETTE), report);
  }

  /** 자리를 바로 돌려주고, 다 구워지면 그 자리의 번호가 바뀐다 */
  wear(look: Look): { readonly worn: Worn; readonly ready: Promise<void> } {
    const key = `${cutOf(look)}/${look.colors.join('-')}`;
    const known = this.#worn.get(key);
    if (known) return known;
    const worn: Worn = { layer: 0, row: 0 };
    const entry = { worn, ready: this.#bake(look, worn, this.#worn.size + 1) };
    this.#worn.set(key, entry);
    entry.ready.catch(report);
    return entry;
  }

  async #bake(look: Look, worn: Worn, row: number): Promise<void> {
    if (row > this.#capacity * 4) throw new Error('외형 팔레트가 가득 찼다');
    const cut = cutOf(look);
    const shared = this.#layers.get(cut);
    let layer = shared?.index ?? 0;
    if (shared) {
      const [palette] = await Promise.all([this.#ask(look, null), shared.ready]);
      this.#paint(row, palette);
    } else {
      layer = this.#layers.size + 1;
      if (layer > this.#capacity) throw new Error('외형 시트가 가득 찼다');
      const baked = this.#ask(look, layer);
      const ready = baked.then(() => {});
      this.#layers.set(cut, { index: layer, ready });
      this.#paint(row, await baked);
    }
    worn.layer = layer;
    worn.row = row;
  }

  /** 팔레트를 받는다. layer가 있으면 시트도 구워 그 층에 넣는다 */
  async #ask(look: Look, layer: number | null): Promise<Uint8Array> {
    const id = ++this.#sent;
    const request: BakeRequest = { id, look, sheet: layer !== null };
    const reply = await new Promise<BakeReply>((resolve) => {
      this.#waiting.set(id, resolve);
      this.#worker.postMessage(request);
    });
    if ('error' in reply) throw new Error(reply.error);
    if (reply.bakedMs !== null) this.bakedMs.push(reply.bakedMs);
    if (reply.sheet && layer !== null) {
      this.sheets.image.data?.set(reply.sheet, layer * LAYER_BYTES);
      this.sheets.addLayerUpdate(layer);
      this.sheets.needsUpdate = true;
    }
    return reply.palette;
  }

  /** 색 하나면 모든 번호를 그 색으로 */
  #paint(row: number, colors: ArrayLike<number>): void {
    const data = this.palettes.image.data as Uint8Array;
    for (let i = 4; i < ROW_BYTES; i++) data[row * ROW_BYTES + i] = colors[i % colors.length] ?? 0;
    this.palettes.needsUpdate = true;
  }
}

/** 굽지 못한 사람은 실루엣으로 남는다 */
const report = (cause: unknown): void => console.error('외형 굽기 실패:', cause);
