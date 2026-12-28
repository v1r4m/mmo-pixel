import type { ZoneId } from '@caravan/content';
import { LANDS, ZONE_IDS, ZONE_NAMES } from '@caravan/content';
import type { Departing, TravelReply } from '@caravan/shared';
import { ROAD_ROOM } from '@caravan/shared';
import { signal } from '@preact/signals';
import type { ZoneLink } from '../net/zone.ts';

const WHY = {
  bad: '지금은 할 수 없어요',
  fast: '잠시 뒤에 다시 해 주세요',
  far: '내 차 안에서만 떠날 수 있어요',
} as const;
/** 하지 못한 까닭을 띄워 두는 시간, ms */
const NOTE = 3000;

export const nameOf = (zone: string): string => ZONE_NAMES[zone as ZoneId] ?? zone;

/** 화면에 뜬 것 하나. left는 남은 초 */
export type Travel =
  /** 운전석에 앉아 목적지를 고른다 */
  | { readonly at: 'wheel'; readonly places: readonly { readonly to: ZoneId; readonly here: boolean }[] }
  /** 곧 떠난다. ready는 내가 좋다고 했는지 */
  | {
      readonly at: 'leaving';
      readonly to: string;
      readonly driver: string;
      readonly left: number;
      readonly mine: boolean;
      readonly ready: boolean;
    }
  /** 달리는 중이다. mine이면 건너뛸 수 있다 */
  | { readonly at: 'road'; readonly to: string; readonly left: number; readonly mine: boolean };

type Link = Pick<ZoneLink, 'zone' | 'own' | 'trip' | 'travel' | 'ready' | 'stay' | 'skip'>;
interface Me {
  readonly home: string;
  readonly within: number;
  /** 운전석에 앉아 있다 */
  readonly driving: boolean;
}

/** 도로 여행의 판: 목적지 고르기, 출발 묻기, 도착까지 남은 시간 */
export class TravelModel {
  readonly shown = signal<Travel | undefined>(undefined);
  readonly note = signal('');
  readonly #link: () => Link;
  #leaving: (Departing & { readonly ends: number; readonly ready: boolean }) | undefined;
  #until = 0;
  #asking = false;
  #zone: string | undefined;

  constructor(link: () => Link) {
    this.#link = link;
  }

  /** 서버의 말. 그만두었거나 새 방에 이어졌으면 undefined */
  heard(departing: Departing | undefined, now: number): void {
    this.#leaving = departing && { ...departing, ends: now + departing.left, ready: false };
  }

  /** 화면을 그릴 때마다 부른다. 방금 닿았으면 그 지역의 이름을 준다 */
  update(me: Me, now: number): string | undefined {
    const link = this.#link();
    const { zone, own, trip } = link;
    const inside = me.home !== '' && me.within === 1;
    const mine = inside && me.home === own;
    // 기다리다 내렸다. 다시 타면 서버가 또 묻는다
    if (!inside) this.#leaving = undefined;
    const seconds = (ends: number): number => Math.max(0, Math.ceil((ends - now) / 1000));
    let next: Travel | undefined;
    if (zone === ROAD_ROOM) {
      if (trip) next = { at: 'road', to: trip.to, left: seconds(trip.ends), mine };
    } else if (this.#leaving) {
      const { to, driver, ends, ready } = this.#leaving;
      next = { at: 'leaving', to, driver, left: seconds(ends), mine, ready };
    } else if (mine && me.driving) {
      const places = ZONE_IDS.filter((to) => LANDS[to]).map((to) => ({ to, here: to === zone }));
      next = { at: 'wheel', places };
    }
    if (next?.at !== this.shown.value?.at || now > this.#until) this.note.value = '';
    if (JSON.stringify(next) !== JSON.stringify(this.shown.value)) this.shown.value = next;
    const arrived = this.#zone === ROAD_ROOM && zone !== ROAD_ROOM ? nameOf(zone) : undefined;
    this.#zone = zone;
    return arrived;
  }

  go(to: ZoneId): Promise<void> {
    return this.#ask((link) => link.travel(to));
  }

  async ready(): Promise<void> {
    await this.#ask(async (link) => {
      const reply = await link.ready();
      if (reply.ok && this.#leaving) this.#leaving = { ...this.#leaving, ready: true };
      return reply;
    });
  }

  stay(): Promise<void> {
    return this.#ask((link) => link.stay());
  }

  skip(): Promise<void> {
    return this.#ask((link) => link.skip());
  }

  async #ask(asked: (link: Link) => Promise<TravelReply>): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    const link = this.#link();
    const reply = await asked(link).catch((): TravelReply => ({ ok: false, reason: 'bad' }));
    this.#asking = false;
    // 답보다 먼저 방을 옮겼으면 떠난 것이다
    if (reply.ok || link !== this.#link()) return;
    this.note.value = WHY[reply.reason];
    this.#until = performance.now() + NOTE;
  }
}
