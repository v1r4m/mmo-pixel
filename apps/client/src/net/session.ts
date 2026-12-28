import type { FollowReply, PartyReply, SeatTicket } from '@caravan/shared';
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
  readonly #rejoin: (seat?: SeatTicket) => Promise<ZoneLink>;
  /** 다른 채널로 옮기는 중. 옛 접속이 끊기는 것은 당연하다 */
  #moving = false;
  readonly #greet: (link: ZoneLink) => void;
  readonly #patience: number;

  /** greet는 새 접속마다 부른다. 말을 듣는 일 따위를 여기서 건다. patience는 다시 이으려 애쓰는 시간, ms */
  constructor(
    first: ZoneLink,
    rejoin: (seat?: SeatTicket) => Promise<ZoneLink>,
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
    // 탄 차가 떠나거나 닿았다
    link.onBoard((seat) => void this.#move(async () => ({ ok: true, seat })));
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
      if (link !== this.#link) return;
      // 자리를 옮기는 동안 옛 접속은 스스로 닫힌다. 옮기지 못했으면 `#move`가 다시 잇는다
      if (this.#moving) return;
      if (code === TAKEN) this.#standing = 'taken';
      else void this.#again();
    });
  }

  /** 다른 채널에 있는 일행에게 간다. 옮기지 못하면 있던 곳에 남는다 */
  follow(name: string): Promise<PartyReply> {
    return this.#move((old) => old.follow(name));
  }

  /** 자리를 받아 그 방으로 옮긴다. 화면은 새 방에 이어질 때까지 옛 방을 본다 */
  async #move(ask: (old: ZoneLink) => Promise<FollowReply>): Promise<PartyReply> {
    const old = this.#link;
    if (this.#moving || !old.alive) return { ok: false, reason: 'bad' };
    this.#moving = true;
    try {
      const reply = await ask(old);
      if (!reply.ok) return reply;
      const next = await this.#enter(reply.seat);
      this.#moving = false;
      this.#watch(next);
      return { ok: true };
    } catch {
      return { ok: false, reason: 'bad' };
    } finally {
      // 옛 접속까지 잃었으면 처음부터 다시 잇는다
      const stranded = this.#moving && !old.alive;
      this.#moving = false;
      if (stranded) void this.#again();
    }
  }

  /** 새 방의 첫 상태까지 받아야 들어간 것이다. 그 전에 화면을 넘기면 차와 사람이 한순간 사라진다 */
  #enter(seat?: SeatTicket): Promise<ZoneLink> {
    const entering = async (): Promise<ZoneLink> => {
      const link = await this.#rejoin(seat);
      await link.look;
      if (!link.alive) throw new Error('들어가자마자 끊겼다');
      return link;
    };
    return within(TRY, entering());
  }

  async #again(): Promise<void> {
    this.#standing = 'lost';
    // 서버가 다시 켜졌을 때 모두가 한꺼번에 몰리지 않게 흩는다
    const rng = createRng(Date.now());
    const end = performance.now() + this.#patience;
    for (let wait = SOON; performance.now() < end; wait = Math.min(LATE, wait * 2)) {
      await sleep(wait * (0.5 + rng()));
      try {
        this.#watch(await this.#enter());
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
