import type { ItemId } from '@caravan/content';
import type { Holding, Holdings, Store } from '@caravan/shared';
import { HOLD, MOST } from '@caravan/shared';
import { computed, signal } from '@preact/signals';
import type { ZoneLink } from '../net/zone.ts';
import { insist, WHY } from './ask.ts';

/** 창고로, 또는 가방으로 옮겨 달라는 부탁. opId는 다시 보내도 같다 */
export interface Move {
  readonly opId: string;
  readonly item: ItemId;
  readonly qty: number;
  readonly to: Store;
}

const NONE: Holdings = { bag: [], storage: [] };
const count = (held: readonly Holding[], item: string): number =>
  held.find((one) => one.item === item)?.qty ?? 0;

function put(held: readonly Holding[], item: string, delta: number): readonly Holding[] {
  const qty = count(held, item) + delta;
  const rest = held.filter((one) => one.item !== item);
  return qty > 0 ? [...rest, { item, qty }].sort((a, b) => (a.item < b.item ? -1 : 1)) : rest;
}

/** 서버의 답이 오기 전에 옮긴 모습. 답이 오면 답을 따른다 */
export function moved(held: Holdings, { item, qty, to }: Move): Holdings {
  const real = Math.min(qty, count(to === 'bag' ? held.storage : held.bag, item));
  const sign = to === 'bag' ? real : -real;
  return { bag: put(held.bag, item, sign), storage: put(held.storage, item, -sign) };
}

/** 가방 화면의 속. 그리는 일은 `bag.tsx`가 한다 */
export class BagModel {
  readonly open = signal(false);
  /** 차 안이면 창고도 보인다 */
  readonly home = signal(false);
  readonly note = signal('');
  readonly known = signal(false);
  readonly #server = signal<Holdings>(NONE);
  readonly #queue = signal<readonly Move[]>([]);
  readonly held = computed(() => this.#queue.value.reduce(moved, this.#server.value));

  readonly #link: () => Pick<ZoneLink, 'items' | 'stow'>;
  readonly #patience: number;
  #busy = false;

  /** patience는 답이 없는 부탁을 되풀이하는 시간, ms. 서버가 자리를 맡아 두는 만큼이다 */
  constructor(link: () => Pick<ZoneLink, 'items' | 'stow'>, patience = HOLD * 1000) {
    this.#link = link;
    this.#patience = patience;
  }

  toggle(open = !this.open.value): void {
    if (open === this.open.value) return;
    this.open.value = open;
    this.note.value = '';
    if (open) void this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.#busy) return;
    const reply = await this.#link()
      .items()
      .catch(() => undefined);
    // 기다리는 사이에 옮기기 시작했으면 그 답이 더 새것이다
    if (!this.#busy && reply?.ok) this.take(reply);
  }

  /** 하나, 또는 모두를 반대쪽으로 옮긴다 */
  move(item: ItemId, to: Store, all: boolean): void {
    const from = to === 'bag' ? this.held.value.storage : this.held.value.bag;
    const have = Math.min(MOST, count(from, item));
    if (!have) return;
    this.note.value = '';
    this.#queue.value = [...this.#queue.value, { opId: crypto.randomUUID(), item, qty: all ? have : 1, to }];
    if (!this.#busy) void this.#work();
  }

  /** 서버가 알려 준 가진 것 */
  take({ bag, storage }: Holdings): void {
    this.#server.value = { bag, storage };
    this.known.value = true;
  }

  /** 차례로 하나씩 부탁한다 */
  async #work(): Promise<void> {
    this.#busy = true;
    for (let next = this.#queue.value[0]; next; next = this.#queue.value[0]) {
      const reply = await insist(() => this.#link().stow(next), this.#patience);
      if (reply.ok) {
        this.take(reply);
        this.#queue.value = this.#queue.value.slice(1);
        continue;
      }
      // 앞의 것이 안 되면 뒤의 것도 틀린 셈 위에 있다. 모두 거두고 서버의 것을 다시 본다
      this.#queue.value = [];
      this.note.value = WHY[reply.reason];
      break;
    }
    this.#busy = false;
    if (this.note.value) await this.refresh();
  }
}
