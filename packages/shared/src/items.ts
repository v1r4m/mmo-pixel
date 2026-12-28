import type { Refusal } from './layout.ts';

/** 가진 것 한 가지. item은 `@caravan/content`의 `ITEMS`의 열쇠 */
export interface Holding {
  readonly item: string;
  readonly qty: number;
}

/** 본인에게만 보낸다. 상태에 넣지 않는다 (docs/design/03-architecture.md §5.4) */
export interface Holdings {
  /** 몸에 지닌 것 */
  readonly bag: readonly Holding[];
  /** 차의 창고 */
  readonly storage: readonly Holding[];
}

export const STORES = ['bag', 'storage'] as const;
export type Store = (typeof STORES)[number];

/** 물건이 쌓이는 곳. box는 차 앞의 나눔 상자라 누구나 넣고 꺼낸다 */
export const SHELVES = [...STORES, 'box'] as const;
export type Shelf = (typeof SHELVES)[number];

/** 장부가 세는 곳. 놓아 둔 가구도 물건이다 */
export const PLACES = [...SHELVES, 'home'] as const;
export type Whereabouts = (typeof PLACES)[number];

/** 한 번에 옮길 수 있는 수 */
export const MOST = 9999;

/** 나눔 상자에 든 것을 상태에 싣는 한 줄 */
export const boxCode = (held: readonly Holding[]): string =>
  held.map(({ item, qty }) => `${item}:${qty}`).join(' ');
export function boxFrom(code: string): Holding[] {
  return code.split(' ').flatMap((one) => {
    const [item, qty] = one.split(':');
    return item && Number(qty) > 0 ? [{ item, qty: Number(qty) }] : [];
  });
}

/**
 * 아이템을 바꾸는 부탁의 답. short: 모자란다, far: 손이 닿지 않는다, fast: 너무 빠르다, bad: 들어줄 수 없는 부탁.
 * 가구를 놓고 옮길 때는 `Refusal`도 온다
 */
export type ItemReply =
  /** box는 나눔 상자를 만졌을 때 거기에 든 것, `boxCode` */
  | ({ readonly ok: true; readonly box?: string } & Holdings)
  | { readonly ok: false; readonly reason: 'short' | 'far' | 'fast' | 'bad' | Refusal };
