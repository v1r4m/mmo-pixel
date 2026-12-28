import type { MoveInput as Input, Invited, ItemReply, PartyReply, Steer, ZoneState } from '@caravan/shared';
import { commandOf, createRng, EMOTES, layoutFrom, MoveInput, ROOM, TICK_RATE } from '@caravan/shared';
import type { Room } from '@colyseus/sdk';
import { Client } from '@colyseus/sdk';

/** 봇들이 겪은 일을 한데 모은 것 */
export interface Tally {
  sent: number;
  said: number;
  heard: number;
  /** 답이 '너무 빠르다'였던 말 */
  hushed: number;
  /** 옮긴 물건. 같은 부탁을 여럿 보낸 것은 한 번으로 센다 */
  stowed: number;
  shared: number;
  /** 일행에 들어간 수와, 일행의 말이 닿은 수 */
  joined: number;
  whispered: number;
  /** 놓거나 옮기거나 치운 가구 */
  arranged: number;
  /** 새로 고침이나 끊김을 흉내 내어 다시 들어간 횟수 */
  rejoined: number;
  /** 서버의 상태가 온 간격, ms */
  gaps: number[];
  /** 서버가 답하는 데 걸린 시간, ms */
  pings: number[];
  /** 있어서는 안 될 일 */
  troubles: string[];
}

export const newTally = (): Tally => ({
  sent: 0,
  said: 0,
  heard: 0,
  hushed: 0,
  stowed: 0,
  shared: 0,
  joined: 0,
  whispered: 0,
  arranged: 0,
  rejoined: 0,
  gaps: [],
  pings: [],
  troubles: [],
});

const ZONE = 'neon-shallows';
const LINES = [
  '비 온다',
  '물에 비친 간판이 예쁘네요',
  '국수 먹으러 갈 사람?',
  'ㅋㅋㅋ',
  '저쪽 골목 가 봤어요?',
];
const BUSY = 'fast';
/** 아무 데나 놓으려는 봇이 들을 만한 답 */
const NO_ROOM = new Set(['room', 'path', 'short', 'person']);

/** 제멋대로 걷고 달리고 구르고 말하고, 이따금 끊겼다 돌아오는 사람 하나 */
export class Bot {
  readonly #url: string;
  readonly #rng: () => number;
  readonly #tally: Tally;
  readonly #churn: number;
  #token = '';
  #room: Room<unknown, ZoneState> | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;
  /** 스스로 나가는 중이면 끊겨도 탈이 아니다 */
  #leaving = false;

  /** churn은 한 번 들어와 머무는 평균 시간, 초 */
  /** 다시 들어오는 중이면 그 일이 끝날 때 */
  #coming: Promise<void> | undefined;

  constructor(url: string, seed: number, tally: Tally, churn: number) {
    this.#url = url;
    this.#rng = createRng(seed);
    this.#tally = tally;
    this.#churn = churn;
  }

  async start(): Promise<void> {
    const answer = await fetch(`${this.#url}/auth/guest`, { method: 'POST' });
    if (!answer.ok) throw new Error(`계정을 받지 못했다: ${answer.status}`);
    this.#token = ((await answer.json()) as { token: string }).token;
    await this.#enter();
    if (!(await this.#room?.request('grant'))) this.#tally.troubles.push('물건을 받지 못했다');
  }

  async stop(): Promise<void> {
    this.#leaving = true;
    clearInterval(this.#timer);
    // 들어오던 중에 서버가 꺼지면 탈이 난 것으로 센다
    await this.#coming;
    await this.#room?.leave();
  }

  async #enter(): Promise<void> {
    const client = new Client(this.#url);
    client.auth.token = this.#token;
    const room = await client.joinOrCreate<ZoneState>(ZONE);
    if (this.#leaving) {
      await room.leave();
      return;
    }
    this.#room = room;
    room.reconnection.enabled = false;
    room.onMessage('chat', () => this.#tally.heard++);
    room.onMessage('emote', () => this.#tally.heard++);
    room.onMessage('party', () => this.#tally.whispered++);
    room.onMessage('invited', ({ from }: Invited) => {
      void this.#together(room, 'answer', { id: from, yes: true }).then((ok) => {
        if (ok) this.#tally.joined++;
      });
    });
    let last: number | undefined;
    room.onStateChange(() => {
      const now = performance.now();
      if (last !== undefined) this.#tally.gaps.push(now - last);
      last = now;
    });
    room.onLeave((code) => {
      if (this.#room !== room || this.#leaving) return;
      this.#tally.troubles.push(`서버가 끊었다: ${code}`);
      clearInterval(this.#timer);
    });
    this.#live(room);
  }

  /** 화면 없는 클라이언트의 한평생: 틱마다 입력을 보낸다 */
  #live(room: Room<unknown, ZoneState>): void {
    const rng = this.#rng;
    const input = room.input({ type: MoveInput, mode: 'reliable' });
    let steer: Steer = { x: 0, z: 0, slow: false };
    let turn = 0;
    let talk = this.#within(10);
    let ping = this.#within(5);
    let stow = this.#within(5);
    let share = this.#within(5);
    let gather = this.#within(5);
    let arrange = this.#within(5);
    let quit = this.#within(this.#churn);
    const began = performance.now();
    let ticks = 0;
    clearInterval(this.#timer);
    this.#timer = setInterval(() => {
      const t = (performance.now() - began) / 1000;
      if (t >= turn) {
        turn = t + 0.15 + rng() * 1.5;
        steer = this.#wander();
      }
      // 시계가 밀리면 실제 클라이언트처럼 밀린 만큼 이어 보낸다
      for (; ticks < t * TICK_RATE; ticks++) {
        Object.assign(input.data satisfies Input, commandOf(steer));
        input.send();
        this.#tally.sent++;
      }
      if (t >= talk) {
        talk = t + this.#within(10);
        void this.#speak(room);
      }
      if (t >= stow) {
        stow = t + this.#within(5);
        void this.#stow(room);
      }
      if (t >= share) {
        share = t + this.#within(5);
        void this.#share(room);
      }
      if (t >= gather) {
        gather = t + this.#within(5);
        void this.#gather(room);
      }
      if (t >= arrange) {
        arrange = t + this.#within(5);
        void this.#arrange(room);
      }
      if (t >= ping) {
        ping = t + this.#within(5);
        room.ping((ms) => this.#tally.pings.push(ms));
      }
      if (t >= quit) {
        quit = Number.POSITIVE_INFINITY;
        void this.#blink(room);
      }
    }, 1000 / TICK_RATE);
  }

  /** 평균이 mean인 시간, 초 */
  #within = (mean: number): number => mean * (0.5 + this.#rng());

  #wander(): Steer {
    const rng = this.#rng;
    if (rng() < 0.15) return { x: 0, z: 0, slow: false };
    const angle = rng() * Math.PI * 2;
    return { x: Math.cos(angle), z: Math.sin(angle), slow: rng() < 0.2, roll: rng() < 0.3 };
  }

  async #speak(room: Room<unknown, ZoneState>): Promise<void> {
    const rng = this.#rng;
    const [type, message] =
      rng() < 0.3
        ? (['emote', { kind: Math.floor(rng() * EMOTES.length) }] as const)
        : (['chat', { text: LINES[Math.floor(rng() * LINES.length)] }] as const);
    try {
      const reply = (await room.request(type, message)) as { ok: boolean; reason?: string };
      if (reply.ok) this.#tally.said++;
      else if (reply.reason === BUSY) this.#tally.hushed++;
      else this.#tally.troubles.push(`말을 받지 않았다: ${reply.reason}`);
    } catch (error) {
      if (this.#room === room && !this.#leaving) this.#tally.troubles.push(`말에 답이 없다: ${error}`);
    }
  }

  /** 가방과 창고 사이로 옮긴다. 답을 못 들은 것처럼 같은 부탁을 세 번 보낸다. 끊기는 틈에도 걸린다 */
  async #stow(room: Room<unknown, ZoneState>): Promise<void> {
    const rng = this.#rng;
    const move = {
      opId: crypto.randomUUID(),
      item: 'lamp',
      qty: 1 + Math.floor(rng() * 8),
      to: rng() < 0.5 ? 'bag' : 'storage',
    };
    try {
      const replies = (await Promise.all([1, 2, 3].map(() => room.request('stow', move)))) as ItemReply[];
      const bad = replies.find((reply) => !reply.ok && reply.reason !== 'short');
      if (bad && this.#room === room) this.#tally.troubles.push(`옮기지 못했다: ${JSON.stringify(bad)}`);
      else if (replies[0]?.ok) this.#tally.stowed++;
    } catch (error) {
      if (this.#room === room && !this.#leaving) this.#tally.troubles.push(`옮기기에 답이 없다: ${error}`);
    }
  }

  /** 아무나 부르고, 일행이 있으면 말을 걸다가 가끔 떠난다 */
  async #gather(room: Room<unknown, ZoneState>): Promise<void> {
    const rng = this.#rng;
    const near = [...room.state.players.keys()].filter((id) => id !== room.sessionId);
    const partied = room.state.players.get(room.sessionId)?.party;
    if (partied && rng() < 0.3) await this.#together(room, 'part', undefined);
    else if (partied && rng() < 0.5)
      await this.#together(room, 'chat', { text: '어디예요?', channel: 'party' });
    else if (near.length) await this.#together(room, 'invite', { id: near[Math.floor(rng() * near.length)] });
  }

  /** 그사이 사람이 떠나거나 일행이 차는 것은 탈이 아니다. 답이 없는 것만 탈이다 */
  async #together(room: Room<unknown, ZoneState>, type: string, message: unknown): Promise<boolean> {
    try {
      return ((await room.request(type, message)) as PartyReply).ok;
    } catch (error) {
      if (this.#room === room && !this.#leaving) this.#tally.troubles.push(`일행에 답이 없다: ${error}`);
      return false;
    }
  }

  /** 먼저 온 두 차의 상자에 모두 몰려 넣고 꺼낸다. 여기서도 같은 부탁을 세 번 보낸다 */
  async #share(room: Room<unknown, ZoneState>): Promise<void> {
    const rng = this.#rng;
    const keys = [...room.state.campers.keys()].slice(0, 2);
    const move = {
      opId: crypto.randomUUID(),
      at: keys[Math.floor(rng() * keys.length)],
      item: 'lamp',
      qty: 1 + Math.floor(rng() * 3),
      to: rng() < 0.6 ? 'bag' : 'box',
    };
    try {
      const replies = (await Promise.all([1, 2, 3].map(() => room.request('share', move)))) as ItemReply[];
      const bad = replies.find((reply) => !reply.ok && reply.reason !== 'short');
      if (bad && this.#room === room) this.#tally.troubles.push(`나누지 못했다: ${JSON.stringify(bad)}`);
      else if (replies.some(({ ok }) => ok)) this.#tally.shared++;
    } catch (error) {
      if (this.#room === room && !this.#leaving) this.#tally.troubles.push(`나누기에 답이 없다: ${error}`);
    }
  }

  /** 가구를 아무 데나 놓고 옮기고 치운다. 안 되는 자리는 서버가 거절한다. 여기서도 같은 부탁을 세 번 보낸다 */
  async #arrange(room: Room<unknown, ZoneState>): Promise<void> {
    const rng = this.#rng;
    const { players, campers } = room.state;
    const layout = layoutFrom(campers.get(players.get(room.sessionId)?.own ?? '')?.layout ?? '');
    const piece = layout[Math.floor(rng() * layout.length)];
    const spot = {
      column: Math.floor(rng() * ROOM.columns),
      row: Math.floor(rng() * ROOM.rows),
      turn: Math.floor(rng() * 4),
    };
    const opId = crypto.randomUUID();
    const dice = rng();
    const [type, message] =
      piece && dice < 0.25
        ? (['remove', { opId, id: piece.id }] as const)
        : piece && dice < 0.6
          ? (['move', { id: piece.id, ...spot }] as const)
          : (['place', { opId, item: 'lamp', from: rng() < 0.5 ? 'bag' : 'storage', ...spot }] as const);
    try {
      const replies = (await Promise.all([1, 2, 3].map(() => room.request(type, message)))) as ItemReply[];
      const bad = replies.find((reply) => !reply.ok && !NO_ROOM.has(reply.reason));
      if (bad && this.#room === room)
        this.#tally.troubles.push(`가구를 ${type} 하지 못했다: ${JSON.stringify(bad)}`);
      else if (replies[0]?.ok) this.#tally.arranged++;
    } catch (error) {
      if (this.#room === room && !this.#leaving) this.#tally.troubles.push(`가구에 답이 없다: ${error}`);
    }
  }

  /** 반은 인사 없이 끊기고 반은 끊지도 않은 채 새 창으로 들어온다. 어느 쪽이든 자리를 물려받는다 */
  async #blink(room: Room<unknown, ZoneState>): Promise<void> {
    this.#room = undefined;
    clearInterval(this.#timer);
    if (this.#rng() < 0.5) {
      void room.leave(false);
      await new Promise((done) => setTimeout(done, this.#within(3) * 1000));
    }
    if (this.#leaving) return;
    const entering = this.#enter();
    this.#coming = entering.catch(() => {});
    try {
      await entering;
      this.#tally.rejoined++;
    } catch (error) {
      this.#tally.troubles.push(`다시 들어가지 못했다: ${error}`);
    }
  }
}
