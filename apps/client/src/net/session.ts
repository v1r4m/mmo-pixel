import { createRng, HOLD, TAKEN } from '@caravan/shared';
import { within } from './join.ts';
import type { ZoneLink } from './zone.ts';

/** 다시 이으려는 간격, ms. 실패할 때마다 두 배로 늘린다 */
const [SOON, LATE] = [250, 4000];
/** 한 번에 기다리는 시간, ms */
const TRY = 5000;
/** 살아 있는지 묻는 간격과, 답을 기다리는 시간, ms */
const [ASK, SILENCE] = [2000, 6000];

/** on: 이어져 있다, lost: 다시 잇는 중, taken: 같은 사람이 다른 곳에서 들어왔다, alone: 포기했다 */
export type Standing = 'on' | 'lost' | 'taken' | 'alone';

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** 끊기면 새 접속으로 다시 잇는다. 서버가 자리를 맡아 두었다가 물려준다 */
export class Session {
  #link: ZoneLink;
  #standing: Standing = 'on';
  readonly #rejoin: () => Promise<ZoneLink>;
  readonly #greet: (link: ZoneLink) => void;
  readonly #patience: number;

  /** greet는 새 접속마다 부른다. 말을 듣는 일 따위를 여기서 건다. patience는 다시 이으려 애쓰는 시간, ms */
  constructor(
    first: ZoneLink,
    rejoin: () => Promise<ZoneLink>,
    greet: (link: ZoneLink) => void,
    patience = HOLD * 1000,
  ) {
    this.#link = first;
    this.#rejoin = rejoin;
    this.#greet = greet;
    this.#patience = patience;
    this.#watch(first);
  }

  get link(): ZoneLink {
    return this.#link;
  }

  get standing(): Standing {
    return this.#standing;
  }

  #watch(link: ZoneLink): void {
    this.#link = link;
    this.#standing = 'on';
    this.#greet(link);
    let asked: number | undefined;
    // 창을 가리면 시계가 느려진다. 묻지 않은 동안은 답이 없다고 치지 않는다
    const timer = setInterval(() => {
      if (asked === undefined) {
        asked = performance.now();
        link.ping(() => {
          asked = undefined;
        });
      } else if (performance.now() - asked > SILENCE) link.cut();
    }, ASK);
    void link.gone.then((code) => {
      clearInterval(timer);
      if (code === TAKEN) this.#standing = 'taken';
      else void this.#again();
    });
  }

  async #again(): Promise<void> {
    this.#standing = 'lost';
    // 서버가 다시 켜졌을 때 모두가 한꺼번에 몰리지 않게 흩는다
    const rng = createRng(Date.now());
    const end = performance.now() + this.#patience;
    for (let wait = SOON; performance.now() < end; wait = Math.min(LATE, wait * 2)) {
      await sleep(wait * (0.5 + rng()));
      try {
        this.#watch(await within(TRY, this.#rejoin()));
        return;
      } catch (error) {
        if (!(error instanceof Error)) continue;
        if (error.message === 'taken') {
          this.#standing = 'taken';
          return;
        }
        if (error.message === 'banned') break;
      }
    }
    this.#standing = 'alone';
  }
}
