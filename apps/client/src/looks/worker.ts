/** 인물 시트를 굽는 Worker. 재단마다 한 번 굽고 IndexedDB에 남긴다. */
import type { Look } from '@caravan/shared';
import { BAKE_VERSION, bakePalette, bakeSheet, cutOf } from './sheet.ts';

export interface BakeRequest {
  readonly id: number;
  readonly look: Look;
  /** 같은 재단의 시트가 이미 있으면 색만 만든다 */
  readonly sheet: boolean;
}

export type BakeReply =
  | {
      readonly id: number;
      readonly palette: Uint8Array<ArrayBuffer>;
      readonly sheet: Uint8Array<ArrayBuffer> | null;
      /** 굽는 데 걸린 시간. 저장된 것을 읽었으면 null */
      readonly bakedMs: number | null;
    }
  | { readonly id: number; readonly error: string };

const STORE = 'sheets';

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openCache(): Promise<IDBDatabase | null> {
  try {
    const request = indexedDB.open('caravan-looks', BAKE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
      db.createObjectStore(STORE);
    };
    // 저장소를 못 쓰는 창에서는 접속할 때마다 굽는다
    return settle(request).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

// 개발 중에는 굽는 코드가 바뀌므로 남기지 않는다
const cache = import.meta.env.DEV ? Promise.resolve(null) : openCache();

async function sheetFor(look: Look): Promise<{ sheet: Uint8Array<ArrayBuffer>; bakedMs: number | null }> {
  const db = await cache;
  const cut = cutOf(look);
  const kept = await (db && settle(db.transaction(STORE).objectStore(STORE).get(cut)).catch(() => null));
  if (kept instanceof Uint8Array) return { sheet: kept as Uint8Array<ArrayBuffer>, bakedMs: null };
  const began = performance.now();
  const sheet = bakeSheet(look);
  const bakedMs = performance.now() - began;
  if (db)
    await settle(db.transaction(STORE, 'readwrite').objectStore(STORE).put(sheet, cut)).catch(() => null);
  return { sheet, bakedMs };
}

const reply = (message: BakeReply, transfer: Transferable[] = []): void =>
  self.postMessage(message, { transfer });

self.onmessage = async ({ data }: MessageEvent<BakeRequest>) => {
  const { id, look } = data;
  try {
    const palette = bakePalette(look);
    const made = data.sheet ? await sheetFor(look) : { sheet: null, bakedMs: null };
    reply({ id, palette, ...made }, made.sheet ? [palette.buffer, made.sheet.buffer] : [palette.buffer]);
  } catch (cause) {
    reply({ id, error: String(cause) });
  }
};
