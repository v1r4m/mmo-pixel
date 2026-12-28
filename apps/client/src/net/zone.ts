import type { Land, ZoneId } from '@caravan/content';
import { LANDS, ROAD } from '@caravan/content';
import type {
  Access,
  Arrangement,
  Body,
  Camper,
  CamperReply,
  ChatReply,
  Departing,
  Emoted,
  Exterior,
  FollowReply,
  Invited,
  ItemReply,
  Look,
  Mate,
  Mover,
  Paint,
  PartyReply,
  PartySaid,
  Perch,
  PersonReply,
  Player,
  ReportReason,
  RestReply,
  Said,
  SeatTicket,
  Seen,
  Steer,
  Store,
  TravelReply,
  Trip,
  ZoneState,
} from '@caravan/shared';
import {
  advance,
  bodyOf,
  Camp,
  commandOf,
  copyBody,
  elsewhereFrom,
  footing,
  GAITS,
  LOT,
  lookFrom,
  MoveInput,
  moverOf,
  partyFrom,
  ROAD_ROOM,
  standing,
} from '@caravan/shared';
import type { Room } from '@colyseus/sdk';
import { Client, CloseCode, Predict } from '@colyseus/sdk';

/** 남을 이만큼 과거로 그린다, ms. 전송 두 번 치라 한 번쯤 늦어도 끊기지 않는다 */
const BEHIND = 100;
/** 어긋난 자리를 좁히는 빠르기, ms. 100ms면 95%가 없어진다 */
const SMOOTH = 33;
/** 한 번에 이보다 멀리 어긋나면 미끄러뜨리지 않고 바로 옮긴다, m */
const TELEPORT = 1;
/** 남의 자리가 한 번에 이만큼 뛰면 순간이동이다. 끊겼다 이어진 걸음과 헷갈리지 않게 더 넉넉하다, m */
const FAR = 3;

/** 남이 보는 한 사람 */
export interface Neighbor extends Seen {
  readonly name: string;
  /** 바뀌지 않는 동안은 같은 객체다. 이 화면이 그릴 줄 모르는 외형이면 없다 */
  readonly look: Look | undefined;
}

/** 길에서 보이는 차의 문 하나 */
export interface Doorway {
  readonly key: string;
  /** 문의 x */
  readonly x: number;
  readonly owner: string;
  readonly mine: boolean;
  /** 지금 내가 들어갈 수 있는지 */
  readonly opens: boolean;
  /** `ACCESS`의 번호 */
  readonly access: number;
  /** 자리를 얻지 못해 주차장에 있다 */
  readonly parked: boolean;
}

export interface ShareBox {
  readonly key: string;
  readonly owner: string;
  readonly mine: boolean;
  /** 든 것. `boxCode`로 적는다 */
  readonly holds: string;
  /** 차가 선 x */
  readonly at: number;
}

export interface Entrance {
  readonly url: string;
  readonly token: string;
  readonly zone: ZoneId;
  /** 서버가 잡아 준 자리. 없으면 서버가 채널을 고른다 */
  readonly seat?: SeatTicket | undefined;
  /** 시험은 땅을 바꿔 끼운다. 서버와 같아야 한다 */
  readonly land?: Land;
}

interface Turn {
  readonly at: number;
  readonly heading: number;
  readonly gait: number;
}

/** 물건에 관한 답을 기다리는 시간, ms */
const ANSWER = 4000;

export interface ZoneLink {
  /** 있는 지역. 달리는 차 안이면 `ROAD_ROOM` */
  readonly zone: string;
  readonly room: Room<unknown, ZoneState>;
  /** 화면을 그릴 때마다 부른다. 때가 된 입력을 보내고 내 자리를 셈한다. 서버의 첫 상태가 오기 전에는 null */
  frame(now: number, steer: Steer): Mover | null;
  /** 지금 화면에 보일 남들. 서버는 가까운 사람만 보낸다 */
  others(): Iterable<readonly [id: string, seen: Neighbor]>;
  /** 서버가 아는 내 외형. 첫 상태가 오면 정해진다 */
  readonly look: Promise<Look | undefined>;
  /** 서버의 답으로 내 자리가 고쳐질 때마다 부른다. 맞았으면 0, m */
  onCorrect(listener: (metres: number) => void): void;
  /** 가까운 사람에게 말한다. 답이 없으면 실패한다 */
  say(text: string): Promise<ChatReply>;
  /** 들린 말. 내 말도 서버가 다듬은 대로 온다 */
  onSaid(listener: (said: Said) => void): void;
  /** 내 가방과 창고 */
  items(): Promise<ItemReply>;
  /** 가방과 창고 사이로 옮긴다. 답이 없으면 실패하며, 옮겨졌는지는 알 수 없다. 같은 opId로 다시 부탁한다 */
  stow(move: { opId: string; item: string; qty: number; to: Store }): Promise<ItemReply>;
  /** 내 가방과 나눔 상자 사이로 옮긴다. at은 상자가 딸린 차의 열쇠. 답이 없으면 같은 opId로 다시 부탁한다 */
  share(move: { opId: string; at: string; item: string; qty: number; to: 'bag' | 'box' }): Promise<ItemReply>;
  /** 손이 닿는 나눔 상자 */
  box(): ShareBox | undefined;
  /** 가진 가구를 내 차에 놓는다. 답이 없으면 같은 opId로 다시 부탁한다 */
  place(what: { opId: string; item: string; from: Store } & Arrangement): Promise<ItemReply>;
  /** 놓아 둔 가구를 옮긴다. id는 배치에 적힌 번호. 여러 번 부탁해도 결과가 같다 */
  move(what: { id: number } & Arrangement): Promise<ItemReply>;
  /** 가구와 그 위에 놓인 것을 창고로 치운다. 답이 없으면 같은 opId로 다시 부탁한다 */
  remove(what: { opId: string; id: number }): Promise<ItemReply>;
  /** 내 차의 열쇠. 첫 상태가 오기 전에는 빈 글 */
  readonly own: string;
  /** 나를 내보낸 차들의 열쇠. 빈칸으로 잇는다 */
  readonly barred: string;
  /** 길에서 보이는 문들. 주차장의 문은 내 차일 때만 센다 */
  doors(): Iterable<Doorway>;
  /** 내가 있는 곳(차 안이나 길)에서 앉고 눕고 기댈 수 있는 자리. 남이 앉았는지는 가리지 않는다 */
  perches(): readonly Perch[];
  /** 자리를 잡는다. at은 자리의 id. 걸으면 일어선다 */
  rest(at: string): Promise<RestReply>;
  /** 서 있는 차들 */
  readonly campers: Iterable<readonly [key: string, camper: Camper]>;
  /** 내 차에 들어올 수 있는 사람을 정한다 */
  allow(to: Access): Promise<CamperReply>;
  /** 내 차를 칠한다. 여러 번 부탁해도 결과가 같다 */
  paint(to: Paint): Promise<CamperReply>;
  /** 지붕 짐, 어닝, 마당, 전구를 정한다. 여러 번 부탁해도 결과가 같다 */
  outfit(to: Exterior): Promise<CamperReply>;
  /** 내 차에서 내보낸다. id는 접속 번호 */
  kick(id: string): Promise<CamperReply>;
  /** 나 아닌 일행. 바뀌지 않는 동안은 같은 배열이다. 갓 이어져 아직 모르면 없다 */
  readonly party: readonly Mate[] | undefined;
  /** 함께 다니자고 부르고, 답하고, 떠난다. id는 접속 번호 */
  invite(id: string): Promise<PartyReply>;
  answer(from: string, yes: boolean): Promise<PartyReply>;
  part(): Promise<PartyReply>;
  /** 다른 채널에 있는 일행 곁에 자리를 잡아 달라고 한다. 그 자리로 옮기는 것은 `Session.follow`가 한다 */
  follow(name: string): Promise<FollowReply>;
  onInvited(listener: (invited: Invited) => void): void;
  /** 내 차 안에서 목적지를 고른다. 함께 탄 사람이 모두 `ready`이거나 시간이 지나면 떠난다 */
  travel(to: ZoneId): Promise<TravelReply>;
  ready(): Promise<TravelReply>;
  /** 떠나기를 그만둔다 */
  stay(): Promise<TravelReply>;
  /** 구경을 건너뛰고 바로 도착한다. 차 주인만 */
  skip(): Promise<TravelReply>;
  /** 타고 있는 차가 곧 떠난다. 그만두면 undefined */
  onDeparting(listener: (departing: Departing | undefined) => void): void;
  /** 옮겨 탈 방의 자리. `Session`이 받아서 옮긴다 */
  onBoard(listener: (seat: SeatTicket) => void): void;
  /** 달리는 중이면 가는 곳과 도착할 때(`performance.now()`) */
  readonly trip: { readonly to: string; readonly ends: number } | undefined;
  /** 일행에게만 말한다. 다른 채널에 있어도 닿는다 */
  sayToParty(text: string): Promise<ChatReply>;
  onPartySaid(listener: (said: PartySaid) => void): void;
  /** kind는 EMOTES의 번호 */
  emote(kind: number): Promise<ChatReply>;
  onEmoted(listener: (emoted: Emoted) => void): void;
  /** 그 사람의 말을 가렸는지 묻고, 가리거나 풀고, 신고한다. id는 접속 번호 */
  about(id: string): Promise<PersonReply>;
  block(id: string, on: boolean): Promise<PersonReply>;
  report(id: string, reason: ReportReason): Promise<PersonReply>;
  /** 끊기면 false. 다시 잇는 일은 `session.ts`가 새 접속으로 한다 */
  readonly alive: boolean;
  /** 끊기면 닫기 번호로 끝난다 */
  readonly gone: Promise<number>;
  /** 서버가 답하는 데 걸린 시간을 알려 준다. 답이 없으면 부르지 않는다 */
  ping(answered: () => void): void;
  /** 답이 없는 회선을 버린다. 브라우저가 끊긴 것을 알 때까지 기다리지 않는다 */
  cut(): void;
  leave(): Promise<void>;
}

/**
 * 지역에 들어간다. 예측, 보정, 보간은 SDK의 `Predict`가 하고 여기서는 우리 규칙을 끼운다.
 * (고른 까닭은 docs/design/03-architecture.md §4)
 */
export async function enterZone(entrance: Entrance): Promise<ZoneLink> {
  try {
    return await enterRoom(entrance);
  } catch (error) {
    // 다른 지역에 있거나 달리는 차에 타고 있다. 서버가 알려 준 곳으로 간다
    const where = error instanceof Error ? elsewhereFrom(error.message) : undefined;
    if (!where) throw error;
    return enterRoom({ ...entrance, ...('zone' in where ? { zone: where.zone as ZoneId } : where) });
  }
}

async function enterRoom({ url, token, zone, seat, land: other }: Entrance): Promise<ZoneLink> {
  const name = seat?.name ?? zone;
  const land = name === ROAD_ROOM ? ROAD : (other ?? LANDS[name as ZoneId]);
  if (!land) throw new Error(`아직 걸을 수 없는 지역: ${name}`);
  const client = new Client(url);
  client.auth.token = token;
  const room: Room<unknown, ZoneState> = seat
    ? await client.consumeSeatReservation<ZoneState>(seat)
    : await client.joinOrCreate<ZoneState>(zone);
  room.reconnection.enabled = false;
  let alive = true;
  let end: (code: number) => void = () => {};
  const gone = new Promise<number>((done) => {
    end = (code) => {
      alive = false;
      done(code);
    };
  });
  room.onLeave((code) => end(code));
  const predict = Predict.get(room, { mode: 'lerp', delay: BEHIND });
  predict.attachAll('players', { mode: 'lerp', fields: ['x', 'y', 'z', 'within'], snap: FAR });
  const input = room.input({ type: MoveInput, mode: 'reliable' });

  let listener: (metres: number) => void = () => {};
  const camp = new Camp(land);
  const follow = (player: Player) => {
    const body: Body = bodyOf(standing(0, 0, 0));
    copyBody(body, player);
    const before = { x: 0, z: 0 };
    const sim = predict.sim({
      input,
      // 감싸 두면 SDK가 모든 숫자를 화면 값으로 다루지 않는다. 방향이 바뀐 것이 순간이동으로 읽히지 않게 한다
      world: { body },
      step: ({ dt }, world, command) => {
        camp.update(room.state.campers.entries());
        const { own, barred, mates } = player;
        advance(world.body, command, dt, camp.placeFor({ home: world.body.home, own, barred, mates }));
      },
      adopt: (world) => {
        before.x = world.body.x;
        before.z = world.body.z;
        copyBody(world.body, player);
      },
      pose: ({ body: { x, y, z, within } }) => ({ x, y, z, within }),
      onReconcile: () => listener(Math.hypot(body.x - before.x, body.z - before.z)),
      smoothMs: SMOOTH,
      snap: TELEPORT,
    });
    return { body, sim };
  };
  let me: ReturnType<typeof follow> | undefined;
  let heard: (said: Said) => void = () => {};
  room.onMessage('chat', (said: Said) => heard(said));
  let felt: (emoted: Emoted) => void = () => {};
  room.onMessage('emote', (emoted: Emoted) => felt(emoted));
  let called: (invited: Invited) => void = () => {};
  room.onMessage('invited', (invited: Invited) => called(invited));
  let told: (said: PartySaid) => void = () => {};
  room.onMessage('party', (said: PartySaid) => told(said));
  let asked: (departing: Departing | undefined) => void = () => {};
  room.onMessage('departing', (departing: Departing) => asked(departing));
  room.onMessage('staying', () => asked(undefined));
  let boarded: (seat: SeatTicket) => void = () => {};
  room.onMessage('board', (next: SeatTicket) => boarded(next));
  let trip: ZoneLink['trip'];
  room.onMessage('trip', ({ to, left }: Trip) => {
    trip = { to, ends: performance.now() + left };
  });
  let mates: { readonly code: string; readonly party: readonly Mate[] } = { code: '', party: [] };
  const look = new Promise<Look | undefined>((done) => {
    const check = (): void => {
      const mine = room.state?.players?.get(room.sessionId);
      if (!mine) return;
      room.onStateChange.remove(check);
      done(lookFrom(mine.look));
    };
    room.onStateChange(check);
    room.onLeave(() => done(undefined));
    check();
  });

  let clock = 0;
  /** 남들의 외형과, 아직 화면에 옮기지 않은 방향과 걸음 */
  const known = new WeakMap<Player, { code: string; look: Look | undefined; turns: Turn[] }>();
  /** 방향과 걸음은 섞을 수 없는 값이라 SDK가 늦추지 않는다. 자리와 같은 만큼 늦춰야 발보다 몸이 먼저 돌지 않는다 */
  const recall = (player: Player) => {
    let kept = known.get(player);
    if (kept?.code !== player.look) {
      kept = { code: player.look, look: lookFrom(player.look), turns: kept?.turns ?? [] };
      known.set(player, kept);
    }
    const { turns } = kept;
    const newest = turns.at(-1);
    if (newest?.heading !== player.heading || newest.gait !== player.gait)
      turns.push({ at: clock, heading: player.heading, gait: player.gait });
    while (turns[1] && turns[1].at <= clock - BEHIND) turns.shift();
    return { look: kept.look, heading: turns[0]?.heading ?? 0, gait: GAITS[turns[0]?.gait ?? 0] ?? 'idle' };
  };
  /** 지난 틱 뒤에 눌린 것. 틱보다 짧게 누른 키도 한 틱은 듣는다 */
  let tapped: Steer | undefined;

  return {
    zone: name,
    room,
    look,
    gone,
    ping: (answered) => room.ping(answered),
    cut() {
      end(CloseCode.ABNORMAL_CLOSURE);
      room.connection.close();
    },
    frame(now, steer) {
      clock = now;
      const due = predict.tick(now);
      if (!me) {
        const player = room.state?.players?.get(room.sessionId);
        if (!player) return null;
        me = follow(player);
      }
      const moving = steer.x !== 0 || steer.z !== 0;
      if (moving || steer.roll)
        tapped =
          moving || !tapped ? { ...steer, roll: steer.roll || tapped?.roll } : { ...tapped, roll: true };
      for (let i = 0; i < due; i++) {
        Object.assign(input.data, commandOf(tapped ?? steer));
        input.send();
        tapped = undefined;
      }
      const { body, sim } = me;
      const value = (field: 'x' | 'y' | 'z' | 'within'): number => sim.value(field);
      return { ...moverOf(body), x: value('x'), y: value('y'), z: value('z'), within: value('within') };
    },
    *others() {
      for (const [id, player] of room.state?.players ?? []) {
        if (id === room.sessionId) continue;
        const shown = predict.read(player, ['x', 'y', 'z', 'within']);
        yield [id, { ...shown, ...recall(player), home: player.home, name: player.name }];
      }
    },
    get own() {
      return room.state?.players?.get(room.sessionId)?.own ?? '';
    },
    get barred() {
      return room.state?.players?.get(room.sessionId)?.barred ?? '';
    },
    *doors() {
      const me = room.state?.players?.get(room.sessionId);
      if (!me) return;
      camp.update(room.state.campers.entries());
      const { own, barred, mates } = me;
      for (const [key, { owner, access, spot }] of room.state.campers) {
        const parked = spot === LOT;
        const home = camp.home(key);
        if (!home || (parked && key !== own)) continue;
        const opens = camp.opens(key, { home: '', own, barred, mates });
        yield { key, x: home.door.x, owner, mine: key === own, opens, access, parked };
      }
    },
    box() {
      const player = room.state?.players?.get(room.sessionId);
      if (player?.home !== '') return undefined;
      camp.update(room.state.campers.entries());
      const key = camp.boxNear(footing(moverOf(player)));
      const camper = key === undefined ? undefined : room.state.campers.get(key);
      if (key === undefined || !camper) return undefined;
      const { owner, spot, box: holds } = camper;
      return { key, owner, mine: key === player.own, holds, at: camp.xOf(spot) };
    },
    perches() {
      const home = room.state?.players?.get(room.sessionId)?.home;
      if (home === undefined) return [];
      camp.update(room.state.campers.entries());
      return camp.perches(home);
    },
    rest: (at) => room.request('rest', { at }),
    get campers() {
      return room.state?.campers?.entries() ?? [];
    },
    allow: (to) => room.request('access', { to }),
    paint: (to) => room.request('paint', { to }, { timeout: ANSWER }),
    outfit: (to) => room.request('outfit', { to }, { timeout: ANSWER }),
    kick: (id) => room.request('kick', { id }),
    get alive() {
      return alive;
    },
    onCorrect(next) {
      listener = next;
    },
    items: () => room.request('items', undefined, { timeout: ANSWER }),
    stow: (move) => room.request('stow', move, { timeout: ANSWER }),
    share: (move) => room.request('share', move, { timeout: ANSWER }),
    place: (what) => room.request('place', what, { timeout: ANSWER }),
    move: (what) => room.request('move', what, { timeout: ANSWER }),
    remove: (what) => room.request('remove', what, { timeout: ANSWER }),
    get party() {
      const code = room.state?.players?.get(room.sessionId)?.party;
      if (code === undefined) return undefined;
      if (code !== mates.code) mates = { code, party: partyFrom(code) };
      return mates.party;
    },
    invite: (id) => room.request('invite', { id }),
    answer: (id, yes) => room.request('answer', { id, yes }),
    part: () => room.request('part'),
    follow: (name) => room.request('follow', { name }),
    onInvited(next) {
      called = next;
    },
    travel: (to) => room.request('travel', { to }),
    ready: () => room.request('ready'),
    stay: () => room.request('stay'),
    skip: () => room.request('skip'),
    onDeparting(next) {
      asked = next;
    },
    onBoard(next) {
      boarded = next;
    },
    get trip() {
      return trip;
    },
    sayToParty: (text) => room.request('chat', { text, channel: 'party' }),
    onPartySaid(next) {
      told = next;
    },
    say: (text) => room.request('chat', { text }),
    onSaid(next) {
      heard = next;
    },
    emote: (kind) => room.request('emote', { kind }),
    onEmoted(next) {
      felt = next;
    },
    about: (id) => room.request('about', { id }),
    block: (id, on) => room.request('block', { id, on }),
    report: (id, reason) => room.request('report', { id, reason }),
    async leave() {
      await room.leave();
    },
  };
}
