import type { ItemId } from '@caravan/content';
import type { Holding, Holdings, ItemReply, Shelf } from '@caravan/shared';
import { boxFrom, HOLD, MOST } from '@caravan/shared';
import { computed, signal } from '@preact/signals';
import type { ShareBox, ZoneLink } from '../net/zone.ts';
import { insist, WHY } from './ask.ts';

/** 가방과, 창고나 나눔 상자 사이로 옮겨 달라는 부탁. opId는 다시 보내도 같다 */
export interface Move {
  readonly opId: string;
  readonly item: ItemId;
  readonly qty: number;
  readonly from: Shelf;
  readonly to: Shelf;
  /** 나눔 상자면 딸린 차의 열쇠 */
  readonly at?: string | undefined;
}

type Shelves = Holdings & { readonly box: readonly Holding[] };
const NONE: Shelves = { bag: [], storage: [], box: [] };
const count = (held: readonly Holding[], item: string): number =>
  held.find((one) => one.item === item)?.qty ?? 0;

function put(held: readonly Holding[], item: string, delta: number): readonly Holding[] {
  const qty = count(held, item) + delta;
  const rest = held.filter((one) => one.item !== item);
  return qty > 0 ? [...rest, { item, qty }].sort((a, b) => (a.item < b.item ? -1 : 1)) : rest;
}

/** 서버의 답이 오기 전에 옮긴 모습. 답이 오면 답을 따른다 */
export function moved<S extends Partial<Record<Shelf, readonly Holding[]>>>(
  held: S,
  { item, qty, from, to }: Move,
): S {
  const [source, target] = [held[from] ?? [], held[to] ?? []];
  const real = Math.min(qty, count(source, item));
  return { ...held, [from]: put(source, item, -real), [to]: put(target, item, real) };
}

type Link = Pick<ZoneLink, 'items' | 'stow' | 'share'>;

/** 가방 화면의 속. 그리는 일은 `bag.tsx`가 한다 */
export class BagModel {
  readonly open = signal(false);
  /** 차 안이면 창고도 보인다 */
  readonly home = signal(false);
  /** 손이 닿는 나눔 상자와 주인. 있으면 창고 대신 보인다 */
  readonly box = signal<Pick<ShareBox, 'key' | 'owner' | 'mine'> | undefined>(undefined);
  readonly note = signal('');
  readonly known = signal(false);
  readonly #server = signal<Shelves>(NONE);
  /** 상태에서 마지막으로 본 상자 속 */
  #seen = '';
  readonly #queue = signal<readonly Move[]>([]);
  readonly #shelves = computed(() => this.#queue.value.reduce<Shelves>(moved, this.#server.value));
  readonly held = computed((): Holdings => {
    const { bag, storage } = this.#shelves.value;
    return { bag, storage };
  });
  /** 곁의 나눔 상자에 든 것 */
  readonly shared = computed(() => this.#shelves.value.box);

  readonly #link: () => Link;
  readonly #patience: number;
  #busy = false;

  /** patience는 답이 없는 부탁을 되풀이하는 시간, ms. 서버가 자리를 맡아 두는 만큼이다 */
  constructor(link: () => Link, patience = HOLD * 1000) {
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

  /** 화면을 그릴 때마다 알린다. 상자 속은 상태에서 바뀐 때에만 옮긴다: 방금 받은 답이 상태보다 새것일 수 있다 */
  approach(near: ShareBox | undefined): void {
    const before = this.box.value;
    if (near?.key !== before?.key) {
      this.box.value = near && { key: near.key, owner: near.owner, mine: near.mine };
      this.note.value = '';
    } else if (!near || near.holds === this.#seen) return;
    this.#seen = near?.holds ?? '';
    this.#server.value = { ...this.#server.value, box: boxFrom(this.#seen) };
  }

  /** 하나, 또는 모두를 반대쪽으로 옮긴다 */
  move(item: ItemId, to: Shelf, all: boolean): void {
    const at = this.box.value?.key;
    const from: Shelf = to !== 'bag' ? 'bag' : at === undefined ? 'storage' : 'box';
    const have = Math.min(MOST, count(this.#shelves.value[from], item));
    if (!have) return;
    this.note.value = '';
    const what = { opId: crypto.randomUUID(), item, qty: all ? have : 1, from, to, at };
    this.#queue.value = [...this.#queue.value, what];
    if (!this.#busy) void this.#work();
  }

  /** 서버가 알려 준 가진 것 */
  take({ bag, storage }: Holdings): void {
    this.#server.value = { ...this.#server.value, bag, storage };
    this.known.value = true;
  }

  #ask({ opId, item, qty, from, to, at }: Move): Promise<ItemReply> {
    if (at !== undefined && (from === 'box' || to === 'box'))
      return this.#link().share({ opId, at, item, qty, to: to === 'box' ? 'box' : 'bag' });
    return this.#link().stow({ opId, item, qty, to: to === 'bag' ? 'bag' : 'storage' });
  }

  /** 차례로 하나씩 부탁한다 */
  async #work(): Promise<void> {
    this.#busy = true;
    for (let next = this.#queue.value[0]; next; next = this.#queue.value[0]) {
      const reply = await insist(() => this.#ask(next), this.#patience);
      if (reply.ok) {
        this.take(reply);
        if (reply.box !== undefined && next.at === this.box.value?.key)
          this.#server.value = { ...this.#server.value, box: boxFrom(reply.box) };
        this.#queue.value = this.#queue.value.slice(1);
        continue;
      }
      // 앞의 것이 안 되면 뒤의 것도 틀린 셈 위에 있다. 모두 거두고 서버의 것을 다시 본다
      this.#queue.value = [];
      const { reason } = reply;
      const boxed = next.from === 'box' || next.to === 'box';
      this.note.value =
        WHY[boxed && reason === 'far' ? 'away' : next.from === 'box' && reason === 'short' ? 'gone' : reason];
      break;
    }
    this.#busy = false;
    if (this.note.value) await this.refresh();
  }
}
