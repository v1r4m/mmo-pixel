import type { ItemId } from '@caravan/content';
import { ITEM_IDS } from '@caravan/content';
import type { Arrangement, FurnitureKind, ItemReply, Piece, Space, Store, Turn } from '@caravan/shared';
import {
  CAMPER,
  floorplan,
  furnitureOf,
  HOLD,
  isFurniture,
  layoutFrom,
  lifted,
  moved,
  ROOM,
  spaceOf,
  spots,
  TEXELS_PER_METER,
  trouble,
  Walk,
} from '@caravan/shared';
import { computed, signal } from '@preact/signals';
import type { ZoneLink } from '../net/zone.ts';
import { insist, WHY } from './ask.ts';
import type { BagModel } from './bagModel.ts';

const M = 1 / TEXELS_PER_METER;

/** 들고 있는 가구. 아직 놓지 않은 것의 번호는 0이고, 어디서 꺼냈는지 적는다 */
export interface Held extends Piece {
  readonly turn: Turn;
  readonly from?: Store;
}

/** 방에 그릴 것: 들고 있는 것까지 놓아 본 배치와, 도드라져 보일 것들 */
export interface Preview {
  readonly layout: readonly Piece[];
  readonly marked: readonly Piece[];
  readonly tone: 'aim' | 'fine' | 'wrong';
}

/** 차의 원점에서 잰 자리, m */
export interface Person {
  readonly x: number;
  readonly z: number;
}

export type Way = readonly [x: -1 | 0 | 1, y: -1 | 0 | 1];

/** 부탁이 받아들여진 뒤 상태가 따라오기를 기다리는 시간, ms */
const SETTLE = 2000;
/** 처음 꺼낸 것을 놓아 볼 자리의 수. 배치 검사 한 번이 2ms라 모두 보지는 않는다 */
const TRIES = 40;
/** 사람이 화면에서 가리는 반폭, m */
const BODY = 0.4;
/** 화면에서는 뒤로 1m 물러나면 이만큼 올라가 보인다 */
const RISE = 0.27;
/** 화면에 보이는 자리의 어림. y는 아래로 갈수록 크다. 카메라의 방위가 고정이라 늘 맞다 */
const seen = ({ left, right, low, high, back, front }: Space): readonly [x: number, y: number] => [
  (left + right) / 2,
  ((back + front) / 2) * RISE - (low + high) / 2,
];

type Link = Pick<ZoneLink, 'place' | 'move' | 'remove'>;

/** 꾸미기의 속. 가구를 하나 들고, 놓아 보고, 서버에 부탁한다. 그리는 일은 `edit.tsx`와 장면이 한다 */
export class EditModel {
  readonly on = signal(false);
  /** 내 차 안이라 꾸밀 수 있다 */
  readonly home = signal(false);
  readonly held = signal<Held | undefined>(undefined);
  /** 가리키고 있는 가구 */
  readonly aim = signal<number | undefined>(undefined);
  readonly note = signal('');
  readonly busy = signal(false);
  readonly #code = signal('');
  readonly #server = computed(() => layoutFrom(this.#code.value));
  /** 부탁해 두고 답을 기다리는 배치. 그동안 되돌아가 보이지 않게 한다 */
  readonly #wish = signal<readonly Piece[] | undefined>(undefined);
  readonly #crowded = signal(false);
  /** 첫째가 나다 */
  #people: readonly Person[] = [];
  #changed: (() => void) | undefined;

  readonly layout = computed(() => this.#wish.value ?? this.#server.value);
  /** 들고 있는 것까지 놓아 본 배치 */
  readonly #tried = computed((): readonly Piece[] => {
    const held = this.held.value;
    if (!held) return this.layout.value;
    return held.id ? (moved(this.layout.value, held.id, held) ?? []) : [...this.layout.value, held];
  });
  readonly #trouble = computed(() => (this.held.value ? trouble(this.#tried.value) : undefined));
  readonly #walk = computed(() =>
    this.held.value && !this.#trouble.value ? new Walk(floorplan(this.#tried.value, 0)) : undefined,
  );
  /** 지금 놓을 수 없는 까닭 */
  readonly wrong = computed(() => this.#trouble.value ?? (this.#crowded.value ? 'person' : undefined));
  readonly preview = computed((): Preview | undefined => {
    if (!this.on.value) return undefined;
    const layout = this.#tried.value;
    const held = this.held.value;
    const marked = lifted(layout, held?.id ?? this.aim.value ?? -1);
    return { layout, marked, tone: held ? (this.wrong.value ? 'wrong' : 'fine') : 'aim' };
  });

  readonly #link: () => Link;
  readonly #bag: Pick<BagModel, 'held' | 'take' | 'refresh'>;
  readonly #patience: number;

  constructor(link: () => Link, bag: Pick<BagModel, 'held' | 'take' | 'refresh'>, patience = HOLD * 1000) {
    this.#link = link;
    this.#bag = bag;
    this.#patience = patience;
  }

  /** 가방과 창고에 있어 꺼내 놓을 수 있는 것 */
  readonly stock = computed((): readonly { item: ItemId & FurnitureKind; qty: number; from: Store }[] => {
    const { bag, storage } = this.#bag.held.value;
    const of = (store: Store) => (store === 'bag' ? bag : storage);
    const items = ITEM_IDS.filter((id) => [...storage, ...bag].some(({ item }) => item === id));
    return items.filter(isFurniture).flatMap((item) => {
      const { held } = this;
      // 꺼내 든 것은 창고에 없는 셈이다
      const count = (store: Store) =>
        (of(store).find((one) => one.item === item)?.qty ?? 0) -
        Number(held.value?.from === store && held.value.kind === item);
      const qty = count('bag') + count('storage');
      return qty ? [{ item, qty, from: count('storage') ? ('storage' as const) : ('bag' as const) }] : [];
    });
  });

  toggle(on = !this.on.value): void {
    if (on === this.on.value || (on && !this.home.value)) return;
    this.on.value = on;
    this.held.value = undefined;
    this.aim.value = undefined;
    this.note.value = '';
    if (on) void this.#bag.refresh();
  }

  /** 화면을 그릴 때마다 부른다. people은 차 안의 사람들이고 첫째가 나다. 내 차 안이 아니면 비운다 */
  update(code: string, people: readonly Person[]): void {
    if (code !== this.#code.value) {
      this.#code.value = code;
      this.#changed?.();
      const held = this.held.value;
      if (held?.id && !this.layout.value.some(({ id }) => id === held.id)) this.held.value = undefined;
    }
    this.home.value = people.length > 0;
    if (!this.home.value) this.toggle(false);
    this.#people = people;
    const walk = this.#walk.value;
    this.#crowded.value = walk !== undefined && this.#crowds(walk);
  }

  /** 누가 가구에 끼이거나 갇히는지 */
  #crowds(walk: Walk): boolean {
    return this.#people.some(({ x, z }) => !walk.has(x, z));
  }

  get #me(): Person {
    return this.#people[0] ?? { x: 0, z: 0 };
  }

  /** 가리킨 것을 든다 */
  lift(id = this.aim.value): void {
    const piece = this.layout.value.find((one) => one.id === id);
    if (!piece || this.busy.value || this.held.value) return;
    this.note.value = '';
    this.aim.value = undefined;
    this.held.value = { ...piece, turn: piece.turn ?? 0 };
  }

  /** 가방이나 창고에 있는 것을 꺼내 든다. 내 곁의 놓을 수 있는 자리에서 시작한다 */
  take(kind: FurnitureKind): void {
    const from = this.stock.value.find(({ item }) => item === kind)?.from;
    if (!from || this.busy.value) return;
    this.held.value = undefined;
    const layout = this.layout.value;
    const at = ({ left, right, back, front }: Space): number => {
      const x = ((left + right - CAMPER.size[0]) / 2) * M - this.#me.x;
      const z = ((back + front) / 2 - ROOM.back) * M - this.#me.z;
      // 내 몸에 가리는 곳보다 옆자리가 먼저다
      return Math.hypot(x, z) + (Math.abs(x) < BODY + ((right - left) / 2) * M ? 2 : 0);
    };
    const near = this.#choices({ kind, turn: 0 })
      .map((one) => ({ ...one, away: at(one.space) }))
      .sort((a, b) => a.away - b.away);
    const [first] = near;
    if (!first) {
      this.note.value = '올려 둘 가구가 없어요';
      return;
    }
    const piece = (seat: Arrangement): Held => ({ ...seat, id: 0, kind, from });
    const free = near.slice(0, TRIES).find(({ seat }) => {
      const tried = [...layout, piece(seat)];
      return !trouble(tried) && !this.#crowds(new Walk(floorplan(tried, 0)));
    });
    this.note.value = '';
    this.aim.value = undefined;
    this.held.value = piece((free ?? first).seat);
  }

  /** 든 것을 놓을 수 있는 칸들. 겹치거나 길을 막는 칸도 있다 */
  #choices({ kind, turn, id = 0 }: { kind: FurnitureKind; turn: Turn; id?: number }): {
    seat: Arrangement;
    space: Space;
  }[] {
    const gone = new Set(lifted(this.layout.value, id));
    const rest = this.layout.value.filter((piece) => !gone.has(piece));
    return spots(kind, turn, rest).flatMap((seat) => {
      const space = spaceOf(seat, rest);
      return space ? [{ seat, space }] : [];
    });
  }

  /** 든 것을 cost가 가장 작은 칸으로 */
  seek(cost: (space: Space) => number): void {
    const held = this.held.value;
    if (held) this.#put(held, cost);
  }

  #put(held: Held, cost: (space: Space) => number): boolean {
    let best: Arrangement | undefined;
    let least = Number.POSITIVE_INFINITY;
    for (const { seat, space } of this.#choices(held)) {
      const now = cost(space);
      if (now < least) [best, least] = [seat, now];
    }
    if (!best) return false;
    const { column, row, turn } = best;
    if (column === held.column && row === held.row && turn === held.turn) return true;
    this.note.value = '';
    this.held.value = { ...held, column, row, turn };
    return true;
  }

  /** 화살표: 든 것이 있으면 그쪽으로 한 칸, 없으면 그쪽의 가구를 가리킨다 */
  step([dx, dy]: Way): void {
    const { held, layout } = this;
    const now = held.value ?? layout.value.find(({ id }) => id === this.aim.value);
    const space =
      now &&
      spaceOf(
        now,
        layout.value.filter(({ id }) => id !== held.value?.id),
      );
    const from = space ? seen(space) : undefined;
    const cost = (to: Space): number => {
      const [x, y] = seen(to);
      if (!from) return Math.hypot(x - (this.#me.x / M + CAMPER.size[0] / 2), y);
      const [right, down] = [x - from[0], y - from[1]];
      const along = right * dx + down * dy;
      return along < 0.5 ? Number.POSITIVE_INFINITY : along + 3 * Math.abs(right * dy + down * dx);
    };
    if (held.value) {
      this.#put(held.value, cost);
      return;
    }
    let least = Number.POSITIVE_INFINITY;
    for (const piece of layout.value) {
      const to = piece.id === this.aim.value ? undefined : spaceOf(piece, layout.value);
      const away = to ? cost(to) : Number.POSITIVE_INFINITY;
      if (away >= least) continue;
      least = away;
      this.aim.value = piece.id;
    }
  }

  /** 가운데를 지키며 시계 방향으로 한 번 돌린다. 들고 있지 않으면 가리킨 것을 들어 돌린다 */
  turn(): void {
    if (!this.held.value) this.lift();
    const held = this.held.value;
    if (!held) return;
    if (furnitureOf(held.kind).on === 'wall') {
      this.note.value = '벽에 건 것은 돌릴 수 없어요';
      return;
    }
    const from = spaceOf(
      held,
      this.layout.value.filter(({ id }) => id !== held.id),
    );
    const turn = ((held.turn + 1) % 4) as Turn;
    const [x, z] = from ? [from.left + from.right, from.back + from.front] : [0, 0];
    // 반 칸 어긋날 때는 왼쪽 뒤와 오른쪽 앞을 번갈아 고른다. 네 번 돌리면 제자리다
    const lean = turn % 2 ? 1 : -1;
    const cost = (to: Space): number =>
      Math.hypot(to.left + to.right - x + lean, to.back + to.front - z + lean) +
      (from ? Math.abs(to.low - from.low) : 0);
    if (!this.#put({ ...held, turn }, cost)) this.note.value = '여기서는 돌릴 수 없어요';
  }

  cancel(): void {
    this.held.value = undefined;
    this.note.value = '';
  }

  /** 든 것을 놓는다 */
  async drop(): Promise<void> {
    const held = this.held.value;
    if (!held || this.busy.value) return;
    const reason = this.wrong.value;
    if (reason) {
      this.note.value = WHY[reason];
      return;
    }
    const { id, kind, column, row, turn, from } = held;
    const before = this.layout.value.find((piece) => piece.id === id);
    const at = { column, row, turn };
    if (before && before.column === column && before.row === row && (before.turn ?? 0) === turn) {
      this.cancel();
      this.aim.value = id;
      return;
    }
    const opId = crypto.randomUUID();
    await this.#request(this.#tried.value, () =>
      from ? this.#link().place({ opId, item: kind, from, ...at }) : this.#link().move({ id, ...at }),
    );
    if (id && this.on.value && !this.held.value) this.aim.value ??= id;
  }

  /** 들었거나 가리킨 것을 위에 놓인 것과 함께 창고로 치운다 */
  async stow(): Promise<void> {
    if (this.busy.value) return;
    const id = this.held.value ? this.held.value.id : this.aim.value;
    if (id === 0) this.cancel();
    if (!id) return;
    const gone = new Set(lifted(this.#server.value, id));
    const opId = crypto.randomUUID();
    await this.#request(
      this.#server.value.filter((piece) => !gone.has(piece)),
      () => this.#link().remove({ opId, id }),
    );
  }

  /** 답이 올 때까지 바라는 배치를 보인다. 안 되면 서버의 배치로 되돌아간다 */
  async #request(wish: readonly Piece[], ask: () => Promise<ItemReply>): Promise<void> {
    const changed = new Promise<void>((done) => {
      this.#changed = done;
    });
    this.busy.value = true;
    this.#wish.value = wish;
    this.held.value = undefined;
    this.aim.value = undefined;
    this.note.value = '';
    const reply = await insist(ask, this.#patience, () => {
      this.note.value = '서버의 답을 기다리고 있어요…';
    });
    if (reply.ok) {
      this.#bag.take(reply);
      await Promise.race([changed, new Promise((done) => setTimeout(done, SETTLE))]);
    } else void this.#bag.refresh();
    this.#wish.value = undefined;
    this.#changed = undefined;
    this.busy.value = false;
    this.note.value = reply.ok ? '' : WHY[reply.reason];
  }
}
