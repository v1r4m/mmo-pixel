import { BARE, exteriorFrom } from './exterior.ts';
import { FIRST_HOME } from './furniture.ts';
import { boxBlock, floorplan, homeBlocks } from './home.ts';
import { layoutFrom } from './layout.ts';
import type { Perch } from './rest.ts';
import { perchesBy, perchesIn, wheelIn } from './rest.ts';
import type { Block, Ground } from './sim/ground.ts';
import type { Home, Place } from './sim/move.ts';

/** 차에 들어올 수 있는 사람. party는 주인의 일행까지다 */
export const ACCESS = ['solo', 'party', 'anyone'] as const;
export type Access = (typeof ACCESS)[number];

/** 차에 관한 부탁의 답. bad: 들어줄 수 없는 부탁, fast: 너무 빠르다 */
export type CamperReply = { readonly ok: true } | { readonly ok: false; readonly reason: 'bad' | 'fast' };

/** 차를 세우는 곳 */
export interface Campsite {
  readonly street: Ground;
  /** 캠프 자리마다 차의 원점이 놓이는 x */
  readonly camps: readonly number[];
  /** 외곽 주차장의 문이 달린 차의 x. 자리가 없는 사람은 모두 이 문으로 저마다 자기 차에 들어간다 */
  readonly lot: number;
  /** 달리는 차다. 문이 열리지 않는다 */
  readonly sealed?: boolean;
}

/** 자리를 얻지 못해 주차장에 있는 차의 spot */
export const LOT = -1;

/** 세워 둔 차 한 대 */
export interface Parked {
  readonly spot: number;
  /** `ACCESS`의 번호 */
  readonly access: number;
  /** `layoutCode`로 적은 가구. 없으면 처음 받는 배치다 */
  readonly layout?: string;
  /** `exteriorCode`로 적은 바깥 꾸밈. 없으면 마당이 빈 차다 */
  readonly exterior?: string;
}

/** 나눔 상자에 손이 닿는 거리, m. 옆의 기대는 자리에서는 닿지 않는다 */
const BOX_REACH = 0.55;

/** 문 앞에 선 사람. 값은 모두 차의 열쇠이고, 비면 없는 것이다 */
export interface Visitor {
  /** 지금 있는 차 */
  readonly home: string;
  /** 내 차 */
  readonly own: string;
  /** 나를 내보낸 차들. 빈칸으로 잇는다 */
  readonly barred: string;
  /** 일행의 차들. 빈칸으로 잇는다 */
  readonly mates: string;
}

const NOWHERE: Visitor = { home: '', own: '', barred: '', mates: '' };

/** 지금 서 있는 차들과 그 사이의 길. 서버의 판정과 클라이언트의 예측이 함께 쓴다 */
export class Camp {
  readonly #site: Campsite;
  #parked: ReadonlyMap<string, Parked> = new Map();
  /** 자리나 가구나 마당이 바뀌었는지 견주는 글 */
  #drawn = '';
  #street: Ground;
  readonly #homes = new Map<string, Home>();
  /** 쉬는 자리. 처음 물을 때 셈한다. 열쇠가 비면 길에 있는 자리다 */
  readonly #perches = new Map<string, readonly Perch[]>();

  constructor(site: Campsite) {
    this.#site = site;
    this.#street = site.street;
  }

  get street(): Ground {
    return this.#street;
  }

  /** 차가 서 있는 x */
  xOf(spot: number): number {
    return this.#site.camps[spot] ?? this.#site.lot;
  }

  home(key: string): Home | undefined {
    return this.#homes.get(key);
  }

  /** 차들이 바뀌었을 때, 또는 틱마다 부른다. 자리와 가구가 그대로면 아무 일도 하지 않는다 */
  update(parked: Iterable<readonly [key: string, camper: Parked]>): void {
    this.#parked = new Map(parked);
    const drawn = Array.from(
      this.#parked,
      ([key, { spot, layout, exterior }]) => `${key}:${spot}:${layout}:${exterior}`,
    ).join('|');
    if (drawn === this.#drawn) return;
    this.#drawn = drawn;
    this.#homes.clear();
    this.#perches.clear();
    const blocks: Block[] = [...this.#site.street.blocks];
    for (const [key, { spot, layout, exterior }] of this.#parked) {
      const x = this.xOf(spot);
      const { ground, door } = floorplan(layout === undefined ? FIRST_HOME : layoutFrom(layout), x);
      this.#homes.set(key, { id: key, ground, door: this.#site.sealed ? { ...door, half: 0 } : door });
      if (spot !== LOT) blocks.push(...homeBlocks(x, exteriorFrom(exterior ?? '') ?? BARE), boxBlock(x));
    }
    this.#street = { ...this.#site.street, blocks };
  }

  /** 이 차 안의 쉬는 자리. 빈 글이면 길에 선 차들의 마당과 옆면이다 */
  perches(key: string): readonly Perch[] {
    const known = this.#perches.get(key);
    if (known) return known;
    const made: Perch[] = [];
    for (const [id, { spot, layout, exterior }] of this.#parked) {
      const x = this.xOf(spot);
      if (id === key)
        made.push(...perchesIn(layout === undefined ? FIRST_HOME : layoutFrom(layout), x), wheelIn(x));
      else if (key === '' && spot !== LOT)
        made.push(...perchesBy(exteriorFrom(exterior ?? '') ?? BARE, x, this.#street));
    }
    this.#perches.set(key, made);
    return made;
  }

  /** 길에 선 사람의 손이 닿는 나눔 상자. 주차장의 차에는 상자가 없다 */
  boxNear({ x, z }: { readonly x: number; readonly z: number }): string | undefined {
    for (const [key, { spot }] of this.#parked) {
      if (spot === LOT) continue;
      const { left, right, front } = boxBlock(this.xOf(spot));
      const away = Math.hypot(Math.max(left - x, 0, x - right), Math.max(z - front, 0));
      if (away < BOX_REACH) return key;
    }
    return undefined;
  }

  /** 이 사람이 걸을 수 있는 곳. 들어갈 수 없는 차는 벽일 뿐이다. 들어가 있는 차에서는 언제든 나올 수 있다 */
  placeFor(who: Visitor = NOWHERE): Place {
    const homes: Home[] = [];
    for (const [key, home] of this.#homes) if (key === who.home || this.opens(key, who)) homes.push(home);
    return { street: this.#street, homes };
  }

  opens(key: string, { own, barred, mates }: Visitor): boolean {
    if (key === own) return true;
    const camper = this.#parked.get(key);
    if (!camper || camper.spot === LOT || barred.split(' ').includes(key)) return false;
    const access = ACCESS[camper.access];
    return access === 'anyone' || (access === 'party' && mates.split(' ').includes(key));
  }
}
