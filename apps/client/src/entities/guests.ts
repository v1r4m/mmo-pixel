import type { Look } from '@caravan/shared';
import { DEFAULT_LOOKS } from '@caravan/shared';
import type { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { BREATH } from '../looks/sheet.ts';
import type { Neighbor } from '../net/zone.ts';
import { follow, still } from './hero.ts';

interface Guest {
  readonly person: Person;
  readonly look: Look;
  /** 숨 쉬는 박자를 서로 어긋나게 한다, 초 */
  readonly late: number;
  /** 다 들어가 있는 차. 밖이나 문간이면 비어 있다 */
  home: string;
}

/** 다른 차에 다 들어가 창으로만 보이는 사람인지. home은 주인공이 있는 차 */
export const veiled = (who: Pick<Neighbor, 'home' | 'within'>, home: string): boolean =>
  who.within === 1 && who.home !== '' && who.home !== home;

/** 서버가 알려 준 남들. 옷을 입히고 다리를 움직인다 */
export class Guests {
  readonly #bank: LookBank;
  readonly #here = new Map<string, Guest>();
  #met = 0;

  constructor(bank: LookBank) {
    this.#bank = bank;
  }

  /** 몸이 보이는 사람들. home은 주인공이 있는 차: 다른 차 안의 사람은 창에만 비친다 */
  people(home: string): Person[] {
    return [...this.#here.values()].flatMap((one) => (one.home && one.home !== home ? [] : [one.person]));
  }

  /** 차 안에 있는 사람들. 앞벽이 사라지는 동안은 몸과 그늘이 함께 있다 */
  get lodgers(): (readonly [home: string, person: Person])[] {
    return [...this.#here.values()].flatMap(({ home, person }) => (home ? [[home, person] as const] : []));
  }

  /** 지금 보이는 모두를 준다. 빠진 사람은 떠난 것이다 */
  update(seen: Iterable<readonly [id: string, who: Neighbor]>, dt: number, t: number): void {
    const gone = new Set(this.#here.keys());
    for (const [id, who] of seen) {
      gone.delete(id);
      const guest = this.#greet(id, who);
      const { person, late } = guest;
      guest.home = veiled(who, '') ? who.home : '';
      const { x, y, z, heading, clip, phase } = follow(person, who, dt);
      Object.assign(person, { x, y, z, heading, clip, phase: still(clip) ? t / BREATH + late : phase });
    }
    for (const id of gone) {
      const guest = this.#here.get(id);
      if (guest) this.#bank.shed(guest.look);
      this.#here.delete(id);
    }
  }

  #greet(id: string, { look: wanted, x, y, z, heading }: Neighbor): Guest {
    // 새 버전의 외형이라 그릴 줄 모르면 첫 벌을 입힌다
    const look = wanted ?? (DEFAULT_LOOKS[0] as Look);
    const known = this.#here.get(id);
    if (known?.look === look) return known;
    const { worn } = this.#bank.wear(look);
    if (known) this.#bank.shed(known.look);
    const person: Person = known?.person ?? { worn, x, y, z, heading, clip: 'idle', phase: 0 };
    person.worn = worn;
    const guest: Guest = { person, look, late: known?.late ?? (this.#met++ * 0.37) % 1, home: '' };
    this.#here.set(id, guest);
    return guest;
  }
}
