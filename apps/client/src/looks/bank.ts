import type { Look } from '@caravan/shared';
import { DEFAULT_LOOKS, lookCode } from '@caravan/shared';
import {
  DataArrayTexture,
  DataTexture,
  NearestFilter,
  RGBAFormat,
  RGFormat,
  SRGBColorSpace,
} from 'three/webgpu';
import { cutOf, PALETTE_SIZE, SHEET } from './sheet.ts';
import { Slots } from './slots.ts';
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
  /** 재단마다 한 층. 벗은 옷의 시트도 자리가 모자랄 때까지는 남겨 둔다 */
  readonly #layers: Slots<string>;
  readonly #rows: Slots<string>;
  /** 층을 다 구웠는지 */
  readonly #baked = new Map<string, Promise<void>>();
  readonly #worn = new Map<string, { worn: Worn; ready: Promise<void>; users: number }>();
  #sent = 0;

  /** capacity: 한 번에 담는 재단 수(1층 1MB). 외형은 네 배까지 */
  constructor(capacity: number) {
    // 0번은 공용 실루엣이다
    this.#layers = new Slots(1, capacity);
    this.#rows = new Slots(1, capacity * 4);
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

  /** 두 그림의 픽셀. 새로 구워지면 같은 자리에 채워진다 */
  get pixels(): { readonly sheets: Uint8Array; readonly palettes: Uint8Array } {
    return {
      sheets: this.sheets.image.data as Uint8Array,
      palettes: this.palettes.image.data as Uint8Array,
    };
  }

  /** 자리를 바로 돌려주고, 다 구워지면 그 자리의 번호가 바뀐다. 떠난 사람의 옷은 `shed`로 벗긴다 */
  wear(look: Look): { readonly worn: Worn; readonly ready: Promise<void> } {
    const key = lookCode(look);
    const known = this.#worn.get(key);
    if (known) {
      known.users++;
      return known;
    }
    const worn: Worn = { layer: 0, row: 0 };
    const entry = { worn, ready: this.#dress(look, worn), users: 1 };
    this.#worn.set(key, entry);
    entry.ready.catch(report);
    return entry;
  }

  /** `wear` 한 번에 한 번 부른다. 아무도 입지 않으면 자리를 내놓는다 */
  shed(look: Look): void {
    const key = lookCode(look);
    const entry = this.#worn.get(key);
    if (!entry || --entry.users > 0) return;
    this.#worn.delete(key);
    // 굽는 중인 자리를 남에게 주면 늦게 온 그림이 그 사람을 덮는다
    const give = (): void => {
      this.#rows.give(key);
      this.#layers.give(cutOf(look));
    };
    entry.ready.then(give, () => {});
  }

  async #dress(look: Look, worn: Worn): Promise<void> {
    const cut = cutOf(look);
    const key = lookCode(look);
    const row = this.#rows.take(key);
    const layer = row && this.#layers.take(cut);
    if (!row || !layer) {
      if (row) this.#rows.give(key);
      throw new Error('옷장이 가득 찼다');
    }
    try {
      const sheet = layer.fresh ? this.#ask(look, layer.index) : undefined;
      if (sheet)
        this.#baked.set(
          cut,
          sheet.then(() => {}),
        );
      const [palette] = await Promise.all([sheet ?? this.#ask(look, null), this.#baked.get(cut)]);
      this.#paint(row.index, palette);
    } catch (cause) {
      this.#rows.give(key);
      this.#layers.give(cut);
      throw cause;
    }
    worn.layer = layer.index;
    worn.row = row.index;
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
