import type { Access, Campsite, Exterior, Paint, Piece, Place, Visitor } from '@caravan/shared';
import { ACCESS, Camp, Camper, exteriorCode, LOT, layoutCode, layoutFrom, paintCode } from '@caravan/shared';

/** 주인이 떠난 차를 치우기까지, ms (docs/design/01-game-design.md §4) */
export const TIDY = 5 * 60_000;

export interface Owner {
  /** 사람의 번호 */
  readonly id: string;
  /** 차의 번호 */
  readonly camperId: string;
  readonly name: string;
  readonly access: Access;
  readonly layout: readonly Piece[];
  readonly paint: Paint;
  readonly exterior: Exterior;
}

interface Pitch {
  readonly ownerId: string;
  readonly camperId: string;
  readonly camper: Camper;
  /** 주인이 내보낸 사람들. 출입을 다시 정하면 지운다 */
  readonly barred: Set<string>;
  /** 주인이 떠난 때. 있으면 undefined */
  left: number | undefined;
}

/** 상태의 `campers`가 갖춘 만큼 */
type Campers = Pick<Map<string, Camper>, 'set' | 'delete' | 'entries'>;

/** 한 채널의 차들: 자리를 주고, 치우고, 누가 들어갈 수 있는지 정한다 */
export class Campground {
  readonly #site: Campsite;
  readonly #state: Campers;
  /** 온 차례대로다. 자리가 나면 먼저 온 차부터 옮긴다 */
  readonly #pitches = new Map<string, Pitch>();
  readonly #camp: Camp;
  #made = 0;

  constructor(site: Campsite, state: Campers) {
    this.#site = site;
    this.#state = state;
    this.#camp = new Camp(site);
  }

  get street(): Camp['street'] {
    return this.#camp.street;
  }

  placeFor(who: Visitor): Place {
    return this.#camp.placeFor(who);
  }

  xOf(spot: number): number {
    return this.#camp.xOf(spot);
  }

  home(key: string): ReturnType<Camp['home']> {
    return this.#camp.home(key);
  }

  /** 주인이 왔다. 서 있던 차가 있으면 그 차이고, 없으면 빈 자리나 주차장에 세운다 */
  arrive({ id, camperId, name, access, layout, paint, exterior }: Owner): string {
    const known = this.#of(id);
    if (known) {
      known[1].left = undefined;
      this.furnish(known[0], layout);
      this.repaint(known[0], paint);
      this.outfit(known[0], exterior);
      return known[0];
    }
    const camper = new Camper();
    camper.owner = name;
    camper.access = ACCESS.indexOf(access);
    camper.spot = this.#free();
    camper.layout = layoutCode(layout);
    camper.paint = paintCode(paint);
    camper.exterior = exteriorCode(exterior);
    const key = `c${++this.#made}`;
    this.#pitches.set(key, { ownerId: id, camperId, camper, barred: new Set(), left: undefined });
    this.#state.set(key, camper);
    this.#changed();
    return key;
  }

  /** 주인의 접속이 끝났다. 차는 잠시 서 있는다 */
  leave(id: string, now: number): void {
    const pitch = this.#of(id)?.[1];
    if (pitch) pitch.left ??= now;
  }

  /** 치울 때가 된 차들 */
  overdue(now: number, after = TIDY): string[] {
    return [...this.#pitches]
      .filter(([, { left }]) => left !== undefined && now - left >= after)
      .map(([key]) => key);
  }

  keyOf(id: string): string | undefined {
    return this.#of(id)?.[0];
  }

  /** 차를 치운다. 안에 있던 사람은 먼저 내보내야 한다 */
  remove(key: string): void {
    this.#pitches.delete(key);
    this.#state.delete(key);
    this.#changed();
  }

  /** 빈 자리가 있으면 주차장에서 가장 오래 기다린 차를 옮긴다. 사람이 타고 있는 차는 두고, 옮겼으면 true */
  promote(occupied: (key: string) => boolean): boolean {
    let moved = false;
    for (const [key, { camper, left }] of this.#pitches) {
      if (camper.spot !== LOT || left !== undefined || occupied(key)) continue;
      const spot = this.#free();
      if (spot === LOT) break;
      camper.spot = spot;
      moved = true;
      this.#changed();
    }
    return moved;
  }

  setAccess(key: string, access: Access): void {
    const pitch = this.#pitches.get(key);
    if (!pitch) return;
    pitch.camper.access = ACCESS.indexOf(access);
    pitch.barred.clear();
  }

  layoutOf(key: string): Piece[] {
    return layoutFrom(this.#pitches.get(key)?.camper.layout ?? '');
  }

  furnish(key: string, layout: readonly Piece[]): void {
    const camper = this.#pitches.get(key)?.camper;
    const code = layoutCode(layout);
    if (!camper || camper.layout === code) return;
    camper.layout = code;
    this.#changed();
  }

  repaint(key: string, paint: Paint): void {
    const camper = this.#pitches.get(key)?.camper;
    if (camper) camper.paint = paintCode(paint);
  }

  /** 바깥을 꾸민다. 마당의 의자는 길을 막으므로 길도 바뀐다 */
  outfit(key: string, exterior: Exterior): void {
    const camper = this.#pitches.get(key)?.camper;
    const code = exteriorCode(exterior);
    if (!camper || camper.exterior === code) return;
    camper.exterior = code;
    this.#changed();
  }

  perches(key: string): ReturnType<Camp['perches']> {
    return this.#camp.perches(key);
  }

  boxNear(who: { readonly x: number; readonly z: number }): string | undefined {
    return this.#camp.boxNear(who);
  }

  /** 차의 번호. 밖으로 내보내지 않는다 */
  camperIdOf(key: string): string | undefined {
    return this.#pitches.get(key)?.camperId;
  }

  /** 나눔 상자 속을 모두에게 보인다 */
  fill(key: string, box: string): void {
    const camper = this.#pitches.get(key)?.camper;
    if (camper) camper.box = box;
  }

  bar(key: string, id: string): void {
    this.#pitches.get(key)?.barred.add(id);
  }

  /** 이 사람을 내보낸 차들. 상태의 `barred`에 적는다 */
  barredFrom(id: string): string {
    return [...this.#pitches]
      .filter(([, { barred }]) => barred.has(id))
      .map(([key]) => key)
      .join(' ');
  }

  #of(id: string): [string, Pitch] | undefined {
    return [...this.#pitches].find(([, { ownerId }]) => ownerId === id);
  }

  #free(): number {
    const taken = new Set(Array.from(this.#pitches.values(), ({ camper }) => camper.spot));
    const spot = this.#site.camps.findIndex((_, i) => !taken.has(i));
    return spot < 0 ? LOT : spot;
  }

  #changed(): void {
    this.#camp.update(this.#state.entries());
  }
}
