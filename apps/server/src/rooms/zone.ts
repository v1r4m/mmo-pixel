import type { Land, ZoneId } from '@caravan/content';
import { ITEM_IDS, ZONE_IDS } from '@caravan/content';
import type {
  Access,
  CamperReply,
  ChatReply,
  Command,
  Departing,
  Emoted,
  Exterior,
  FollowReply,
  Holding,
  Holdings,
  ItemReply,
  Look,
  Mover,
  Paint,
  PartyReply,
  PersonReply,
  Piece,
  RestReply,
  Said,
  TravelReply,
  Trip,
} from '@caravan/shared';
import {
  ACCESS,
  advance,
  BOARDING,
  bodyOf,
  boxCode,
  CHANNEL_SIZE,
  CHAT,
  canRest,
  commandOf,
  copyBody,
  EMOTES,
  elsewhereCode,
  FURNITURE,
  floorplan,
  footing,
  free,
  HOLD,
  isExterior,
  isPaint,
  LOT,
  lookCode,
  MOST,
  MOVED,
  MoveInput,
  moved,
  moverOf,
  OWNER,
  Player,
  partyCode,
  REPORT_REASONS,
  ROAD_ROOM,
  reaches,
  SPARE_SEATS,
  STORES,
  settled,
  sitsAt,
  standing,
  TAKEN,
  TICK_RATE,
  TRIP,
  VAN_SIZE,
  Walk,
  ZoneState,
} from '@caravan/shared';
import type { Client } from '@colyseus/core';
import { ErrorCode, generateId, matchMaker, Room, ServerError } from '@colyseus/core';
import { StateView } from '@colyseus/schema';
import { z } from 'zod';
import type { Arrival, Passport } from '../services/characters.ts';
import type { Arranged, Arranging, Outside } from '../services/home.ts';
import type { Actor, Applied, Sharing, Stowing } from '../services/items.ts';
import type { Lease, Place } from '../services/leases.ts';
import type { Asked, Parties, Post } from '../services/session.ts';
import type { Report } from '../services/social.ts';
import type { Aboard, Landing, Ride } from '../services/travel.ts';
import { land, openRoad } from '../services/travel.ts';
import { Campground, TIDY } from '../systems/campground.ts';
import { clean, mask, Pace } from '../systems/chat.ts';
import { Sight } from '../systems/sight.ts';
import { openSpot } from '../systems/spot.ts';

/** 늦게 몰려온 입력을 한 번에 따라잡는 한도, 틱. 이보다 오래 끊기면 그동안의 걸음은 없던 일이 된다 */
const CATCH_UP = 10;
/** 틱마다 쌓이는 몫. 1보다 조금 커야 시계가 빠른 컴퓨터의 입력이 쌓여 늦어지지 않는다 */
const REFILL = 1.02;

/** 다듬기 전의 글. 풀어 쓴 한글과 섞인 군더더기를 봐줄 만큼만 길다 */
const ChatMessage = z.object({
  text: z.string().max(CHAT.length * 4),
  channel: z.enum(['near', 'party']).default('near'),
});
const EmoteMessage = z.object({
  kind: z
    .int()
    .min(0)
    .max(EMOTES.length - 1),
});
const AboutMessage = z.object({ id: z.string().max(64) });
const BlockMessage = AboutMessage.extend({ on: z.boolean() });
/** 다른 채널에 있는 사람은 접속 번호를 모른다. 이름은 겹치지 않는다 */
const FollowMessage = z.object({ name: z.string().max(40) });
const TravelMessage = z.object({ to: z.enum(ZONE_IDS) });
const AnswerMessage = AboutMessage.extend({ yes: z.boolean() });
const KickMessage = AboutMessage;
const RestMessage = z.object({ at: z.string().max(40) });
const AccessMessage = z.object({ to: z.enum(ACCESS) });
const PaintMessage = z.object({ to: z.custom<Paint>(isPaint) });
const OutfitMessage = z.object({ to: z.custom<Exterior>(isExterior) });
const ReportMessage = AboutMessage.extend({ reason: z.enum(REPORT_REASONS) });
const StowMessage = z.object({
  opId: z.uuid(),
  item: z.enum(ITEM_IDS),
  qty: z.int().min(1).max(MOST),
  to: z.enum(STORES),
});
const ShareMessage = StowMessage.extend({ at: z.string().max(16), to: z.enum(['bag', 'box']) });

const SPOT = { column: z.int(), row: z.int(), turn: z.literal([0, 1, 2, 3]) };
const KINDS = ITEM_IDS.filter((id) => Object.hasOwn(FURNITURE, id));
const PlaceMessage = z.object({ opId: z.uuid(), item: z.enum(KINDS), from: z.enum(STORES), ...SPOT });
const MoveMessage = z.object({ id: z.int32().min(1), ...SPOT });
const RemoveMessage = z.object({ opId: z.uuid(), id: z.int32().min(1) });

/** 신고에 붙일 수 있게 들고 있는 말의 수와 시간, ms */
const RECALL = { lines: 10, ms: 10 * 60_000 };
/** 나간 사람도 이만큼은 신고할 수 있다, ms */
const LINGER = 5 * 60_000;
/** 메뉴를 열고 말을 가리는 부탁과 신고의 빈도. 횟수, ms */
const ASKS = [10, 10_000] as const;
const REPORTS = [3, 60_000] as const;
/** 가방을 열고 물건을 옮기는 빈도 */
const STOWS = [30, 5000] as const;
/** 앉고 눕는 빈도 */
const SITS = [10, 5000] as const;

/** 들어와 있는 한 사람에 딸린 것. 상태에 넣지 않는다 */
interface Seat {
  readonly id: string;
  readonly camperId: string;
  readonly look: Look;
  readonly player: Player;
  readonly client: Client;
  /** 이 방이 가진 권한의 번호 */
  readonly epoch: number;
  readonly sight: Sight<Player>;
  /** 말을 가린 사람들의 번호 */
  readonly blocked: Set<string>;
  /** 지금 처리해도 되는 입력의 수 */
  credit: number;
  /** 입력 없이 지난 틱 */
  quiet: number;
  /** 끊긴 동안 자리를 맡아 둔 것 */
  hold?: ReturnType<ZoneRoom['allowReconnection']>;
  /** 같은 사람의 새 접속이 오는 중이라 접속은 끊고 몸만 남겼다 */
  yielded: boolean;
  /** 다른 방으로 옮기는 중이다. 움직이지도 물건을 만지지도 못한다 */
  boarding: boolean;
  /** 마지막으로 저장한 자리와, 차례로 줄 선 저장 */
  kept: Place;
  saving: Promise<void>;
  /** 차례로 줄 선 가구의 일. 앞의 것이 늦게 닿아 새 배치를 덮지 않게 한다 */
  arranging: Promise<unknown>;
  /** 차례로 줄 선 겉모습의 저장 */
  painting: Promise<unknown>;
  readonly paces: {
    readonly talk: Pace;
    readonly ask: Pace;
    readonly report: Pace;
    readonly stow: Pace;
    readonly rest: Pace;
  };
  /** 최근에 한 말과 그것을 들은 사람들 */
  said: { readonly at: number; readonly text: string; readonly heard: ReadonlySet<string> }[];
}

/** 방이 저장소에 부탁하는 일 */
export interface Desk {
  /** 갈 수 있는 지역 */
  readonly lands: Readonly<Partial<Record<ZoneId, Land>>>;
  readonly parties: Parties;
  arrive(token: string): Promise<Arrival>;
  setBlocked(characterId: string, targetId: string, on: boolean): Promise<void>;
  fileReport(report: Report): Promise<void>;
  holdingsOf(who: Actor): Promise<Holdings>;
  stow(who: Actor, what: Stowing): Promise<Applied>;
  boxOf(camperId: string): Promise<Holding[]>;
  share(who: Actor, what: Sharing): Promise<Applied>;
  layoutOf(camperId: string): Promise<Piece[]>;
  outsideOf(camperId: string): Promise<Outside>;
  accessOf(camperId: string): Promise<Access>;
  arrange(who: Actor, what: Arranging): Promise<Arranged>;
  /** 권한을 잃었으면 false */
  setCamper(
    who: Actor,
    what: { access: Access } | { paint: Paint } | { exterior: Exterior },
  ): Promise<boolean>;
  claimLease(characterId: string, owner: string, onRoad: boolean): Promise<Lease>;
  /** 한 사람이라도 권한을 잃었으면 아무도 옮기지 않고 false */
  depart(
    riders: readonly { readonly id: string; readonly epoch: number }[],
    owner: string,
    place: Place,
  ): Promise<boolean>;
  /** 권한을 잃었으면 false */
  savePlace(characterId: string, epoch: number, place: Place, leaving?: boolean): Promise<boolean>;
}

/** 자리를 저장하는 간격, ms. 서버가 갑자기 꺼지면 이만큼까지 되돌아간다 */
const SAVE = 30_000;
/** 권한의 소식을 나누는 통로 */
const LEASES = 'leases';
/** 늦게 도착한 접속이 이미 밀려났는지 알 수 있게, 들은 소식을 기억하는 시간, ms */
const NEWS = 60_000;
/** 자리를 비켜 준 뒤 새 접속을 기다리는 시간. 방의 예약이 지워지는 때보다 길다, ms */
const HANDOVER = 20_000;
/** 빈 방을 닫기까지, ms. 길 위의 방은 모두 내리면 쓸 일이 없다 */
const EMPTY = 60_000;
const DESERTED = 5000;
/** 잡아 준 자리로 옮겨 가기를 기다리는 시간. 방의 예약이 지워지는 때보다 길다, ms */
const CROSSING = 20_000;

/** 방을 옮기는 단계. 시험은 여기서 서버를 끈다 */
export type Step = 'chosen' | 'opened' | 'left' | 'riding' | 'found' | 'settling';

/** 떠나려고 함께 탄 사람의 대답을 기다리는 차 */
interface Departure {
  readonly to: ZoneId;
  readonly ready: Set<string>;
  /** 물어본 접속들. 내리면 잊고, 다시 타면 또 묻는다 */
  asked: ReadonlySet<string>;
  /** 기다리다 떠나는 때 */
  readonly ends: number;
}
const STILL = commandOf({ x: 0, z: 0, slow: false });

const BAD = { ok: false, reason: 'bad' } as const;
const FAST = { ok: false, reason: 'fast' } as const;

const indoors = ({ within }: Player): boolean => within > 0.5;
/** 벽으로 막히지 않은 두 사람 */
const together = (a: Player, b: Player): boolean => (indoors(a) ? a.home : '') === (indoors(b) ? b.home : '');
/** 밖에서는 집에 다 들어간 사람도 창에 비치므로 알려 준다. 집에서는 다른 집의 사람이 보이지 않는다.
 * 주차장의 문은 하나라 저마다의 차 안은 서로 보이지 않는다 */
const walled = (me: Player, who: Player, lot: boolean): boolean =>
  who.home !== '' && who.home !== me.home && (me.within > 0 || (who.within === 1 && lot));
const finite = (value: number): number => (Number.isFinite(value) ? value : 0);

/** 지역 하나의 한 채널. 이동은 모두 여기서 판정한다 */
export class ZoneRoom extends Room<{ state: ZoneState; input: MoveInput }> {
  override maxClients = CHANNEL_SIZE;
  /** 정원 가운데 일행을 따라오는 사람의 몫 */
  protected readonly spare: number = SPARE_SEATS;
  /** 지금 예약하는 사람은 그 몫을 쓸 수 있다 */
  #welcome = false;
  /** 정상은 초당 20개. 끊겼다 이어지면 몰려오므로 넉넉히 둔다. 빠르기는 `credit`이 막는다 */
  override maxMessagesPerSecond = 200;
  override state = new ZoneState();
  override inputs = this.defineInput(MoveInput, {
    bufferMaxSize: 64,
    sanitize: (input) => {
      input.moveX = finite(input.moveX);
      input.moveZ = finite(input.moveZ);
    },
  });
  #land: Land | undefined;
  #camp: Campground | undefined;
  protected readonly desk: Desk | undefined;
  /** 열쇠는 접속 번호 */
  readonly #seats = new Map<string, Seat>();
  /** 방금 나간 사람들. 신고할 때만 찾는다 */
  readonly #left = new Map<string, Seat>();
  /** 사람마다 들은 가장 새로운 권한의 번호 */
  readonly #news = new Map<string, number>();
  /** 나눔 상자마다 차례로 줄 선 읽기 */
  readonly #filling = new Map<string, Promise<void>>();
  /** 시험은 더 자주 저장하고 덜 기다린다 */
  protected readonly saveEvery: number = SAVE;
  protected readonly holdFor: number = HOLD;
  protected readonly tidyAfter: number = TIDY;
  protected readonly tripFor: number = TRIP;
  protected readonly boardingFor: number = BOARDING;
  /** 길 위의 방이면 가는 지역과 닿는 때. 닿은 뒤에는 차가 내려앉은 방 */
  #trip: { readonly to: ZoneId; ends: number; landed?: string } | undefined;
  /** 열쇠는 차의 열쇠 */
  readonly #departures = new Map<string, Departure>();

  override messages = {
    chat: ({ sessionId }: Client, message: unknown) => this.#chat(sessionId, message),
    emote: ({ sessionId }: Client, message: unknown) => this.#emote(sessionId, message),
    about: ({ sessionId }: Client, message: unknown) => this.#about(sessionId, message),
    block: ({ sessionId }: Client, message: unknown) => this.#block(sessionId, message),
    report: ({ sessionId }: Client, message: unknown) => this.#report(sessionId, message),
    items: ({ sessionId }: Client) => this.#items(sessionId),
    stow: ({ sessionId }: Client, message: unknown) => this.#stow(sessionId, message),
    share: ({ sessionId }: Client, message: unknown) => this.#share(sessionId, message),
    place: ({ sessionId }: Client, message: unknown) => this.#arrange(sessionId, 'place', message),
    move: ({ sessionId }: Client, message: unknown) => this.#arrange(sessionId, 'move', message),
    remove: ({ sessionId }: Client, message: unknown) => this.#arrange(sessionId, 'remove', message),
    access: ({ sessionId }: Client, message: unknown) => this.#access(sessionId, message),
    paint: ({ sessionId }: Client, message: unknown) => this.#paint(sessionId, message),
    outfit: ({ sessionId }: Client, message: unknown) => this.#outfit(sessionId, message),
    invite: ({ sessionId }: Client, message: unknown) => this.#invite(sessionId, message),
    answer: ({ sessionId }: Client, message: unknown) => this.#answer(sessionId, message),
    follow: ({ sessionId }: Client, message: unknown) => this.#follow(sessionId, message),
    part: ({ sessionId }: Client) => this.#part(sessionId),
    travel: ({ sessionId }: Client, message: unknown) => this.#travel(sessionId, message),
    ready: ({ sessionId }: Client) => this.#ready(sessionId),
    stay: ({ sessionId }: Client) => this.#stay(sessionId),
    skip: ({ sessionId }: Client) => this.#skip(sessionId),
    kick: ({ sessionId }: Client, message: unknown) => this.#kick(sessionId, message),
    rest: ({ sessionId }: Client, message: unknown) => this.#rest(sessionId, message),
  };

  /** to가 있으면 그 지역으로 달리는 차 한 대의 방이다 */
  override onCreate({ land, to }: { land: Land; to?: ZoneId }): void {
    this.#land = land;
    // 방을 여는 사람이 보낸 값도 여기로 오므로 이름으로 가린다
    if (to && this.roomName === ROAD_ROOM) {
      this.#trip = { to, ends: performance.now() + this.tripFor };
      this.maxClients = VAN_SIZE;
    }
    const camp = new Campground(land, this.state.campers);
    this.#camp = camp;
    this.setFixedTimestep(({ dt }) => {
      this.#tick(dt, camp);
      for (const key of [...this.#departures.keys()]) this.#wait(key);
      this.#look();
      this.broadcastPatch();
    }, TICK_RATE);
    // 상태는 틱이 끝나자마자 보낸다. 따로 도는 시계에 맡기면 빈 전송과 두 틱을 묶은 전송이 섞인다
    this.patchRate = null;
    // 혼자 있던 사람이 새로 고칠 때 방이 함께 사라지지 않게, 비어도 잠시 열어 둔다
    this.autoDispose = false;
    let empty = performance.now();
    this.clock.setInterval(() => {
      if (this.#seats.size || this.#occupied) empty = performance.now();
      else if (performance.now() - empty > (this.#trip ? DESERTED : EMPTY)) void this.disconnect();
      if (this.#trip && performance.now() >= this.#trip.ends) void this.#arrive(this.#trip);
      this.#tidy(camp);
      this.#gate();
    }, 1000);
    void this.presence.subscribe(LEASES, this.#hearLease);
    this.clock.setInterval(() => {
      for (const seat of this.#seats.values()) void this.#save(seat);
    }, this.saveEvery);
  }

  /** 끊겨서 자리만 남은 사람은 방이 닫힐 때 기다려 주지 않는다. 여기서 마저 저장해야 DB가 먼저 닫히지 않는다 */
  override async onDispose(): Promise<void> {
    void this.presence.unsubscribe(LEASES, this.#hearLease);
    for (const [sessionId, seat] of this.#seats) {
      this.#unseat(sessionId, seat);
      void this.#save(seat, true);
    }
    await Promise.all([...this.#left.values()].map(({ saving }) => saving));
  }

  override async onJoin(
    client: Client,
    _options: unknown,
    { character, camper, blocked, beside, aboard }: Passport,
  ): Promise<void> {
    if (!this.#land || !this.#camp || !this.desk) throw new Error('지역이나 저장소가 정해지지 않은 방이다');
    const { id, name, look } = character;
    const lease = await this.desk.claimLease(id, this.roomId, this.#trip !== undefined);
    if (this.#trip) await this.reached('riding');
    else if (aboard) await this.reached('settling');
    // 권한을 가져온 뒤에 읽는다. 옛 방이 하던 일은 그 전에 모두 끝나 있다
    const [layout, outside] = await Promise.all([
      this.desk.layoutOf(camper.id),
      this.desk.outsideOf(camper.id),
    ]);
    // 기다리는 사이에 더 늦은 접속이 권한을 가져갔다
    if ((this.#news.get(id) ?? 0) > lease.epoch) throw new ServerError(TAKEN, 'taken');
    const player = new Player();
    const before = [...this.#seats].find(([, seat]) => seat.id === id);
    if (before) {
      // 새로 고침이나 다시 이은 것이다. 집 안이든 구르는 중이든 그대로 잇는다
      copyBody(player, before[1].player);
      this.#evict(...before);
    } else {
      const mate = beside === undefined ? undefined : this.#seatOf(beside);
      copyBody(player, bodyOf(this.#arrival(this.#land, mate ? this.#placeOf(mate.player) : lease)));
    }
    void this.presence.publish(LEASES, { id, epoch: lease.epoch, room: this.roomId });
    // 길 위에는 타고 떠난 차 하나뿐이다. 함께 탄 사람의 차는 도착해서 만난다
    if (!this.#trip || this.#camp.keyOf(id))
      player.own = this.#camp.arrive({
        id,
        camperId: camper.id,
        name,
        access: camper.access,
        layout,
        ...outside,
      });
    if (!before) this.#board(this.#camp, player, id, aboard);
    player.barred = this.#camp.barredFrom(id);
    if (player.own) void this.#fill(this.#camp, player.own);
    player.name = name;
    player.look = lookCode(look);
    this.state.players.set(client.sessionId, player);
    this.#seats.set(client.sessionId, {
      id,
      camperId: camper.id,
      look,
      player,
      client,
      epoch: lease.epoch,
      sight: new Sight(),
      blocked: new Set(blocked),
      credit: CATCH_UP,
      quiet: 0,
      yielded: false,
      boarding: false,
      kept: lease,
      saving: Promise.resolve(),
      arranging: Promise.resolve(),
      painting: Promise.resolve(),
      paces: {
        talk: new Pace(CHAT.burst, CHAT.window),
        ask: new Pace(...ASKS),
        report: new Pace(...REPORTS),
        stow: new Pace(...STOWS),
        rest: new Pace(...SITS),
      },
      said: [],
    });
    client.view = new StateView();
    client.view.add(player, OWNER);
    this.desk.parties.arrive(id, name, this.#post);
    this.#makeRoom(this.#camp);
    this.#gate();
    if (this.#trip) {
      const { to, ends } = this.#trip;
      client.send('trip', { to, left: Math.max(0, ends - performance.now()) } satisfies Trip);
    }
  }

  /** 타고 온 차 안에 세운다. 앉아 있었으면 앉은 채다 */
  #board(camp: Campground, player: Player, id: string, aboard: Aboard | undefined): void {
    const key = aboard ? camp.keyOf(aboard.owner) : this.#trip && this.state.campers.keys().next().value;
    const van = key === undefined ? undefined : this.state.campers.get(key);
    const door = key === undefined ? undefined : camp.home(key)?.door;
    if (key === undefined || !van || !door) return;
    if (van.spot === LOT && aboard?.owner !== id) {
      // 주차장의 차에는 손님이 들어갈 수 없다
      this.#stand(camp, player, { x: door.x, z: door.outside });
    } else if (aboard) {
      const { body } = aboard;
      const at = camp.xOf(van.spot);
      copyBody(player, { ...body, home: key, x: body.x + at, fromX: body.fromX + at });
    } else copyBody(player, bodyOf(standing(door.x, door.inside, 0, door.floor, 1, key)));
  }

  /** 저장해 둔 자리의 가장 가까운 빈 곳 */
  #arrival({ street, start }: Land, { zoneId, x, z }: Place): ReturnType<typeof standing> {
    const from = zoneId === this.roomName ? { x, z } : start;
    const spot = openSpot(this.#camp?.street ?? street, from, this.state.players.values());
    return standing(spot.x, spot.z, start.heading);
  }

  /** 끊긴 사람은 그 자리에 서 있는다. 돌아오는 것은 새 접속이 `onJoin`에서 자리를 물려받는 것이다 */
  override onDrop(client: Client): void {
    const seat = this.#seats.get(client.sessionId);
    if (!seat || seat.yielded) return;
    void this.#save(seat);
    // 정원의 한 자리를 맡아 두고, 때가 되면 `onLeave`를 부르게 한다
    seat.hold = this.allowReconnection(client, this.holdFor);
    seat.hold.catch(() => {});
  }

  override async onLeave({ sessionId, view }: Client): Promise<void> {
    view?.dispose();
    // 다른 채널로 옮겨 가 이미 자리가 없는 사람도 정원에서는 지금 빠진다
    this.#gate();
    const seat = this.#seats.get(sessionId);
    if (!seat || seat.yielded) return;
    this.#unseat(sessionId, seat);
    await this.#save(seat, true);
  }

  /**
   * 이 사람이 새로 접속하려 한다. 옛 접속을 먼저 끊어 정원의 한 자리를 비운다.
   * 그러지 않으면 꽉 찬 방에서 새로 고친 사람이 다른 채널로 밀려난다. 몸은 새 접속이 물려받을 때까지 서 있는다.
   * 매치메이커가 방을 고르기 전에 부른다
   */
  async makeWay(id: string): Promise<void> {
    const found = [...this.#seats].find(([, seat]) => seat.id === id);
    if (!found || found[1].yielded) return;
    const [sessionId, seat] = found;
    const before = this.#occupied;
    seat.yielded = true;
    this.clock.setTimeout(() => {
      if (this.#seats.get(sessionId) !== seat) return;
      this.#unseat(sessionId, seat);
      void this.#save(seat, true);
    }, HANDOVER);
    if (seat.hold) seat.hold.reject(new Error('taken'));
    else this.kickClient(sessionId, TAKEN);
    // 정원은 끊는 일이 끝난 뒤에 풀린다
    for (let i = 0; i < 50 && this.#occupied >= before; i++) await new Promise((done) => setImmediate(done));
    this.#gate();
  }

  /** 들어와 있거나, 끊겨서 맡아 두었거나, 예약한 자리의 수 */
  get #occupied(): number {
    // biome-ignore lint/complexity/useLiteralKeys: SDK가 감춘 값이다. 예약까지 세는 공개된 길이 없다
    return this.clients.length + Object.keys(this['_reservedSeats']).length;
  }

  /**
   * 모르는 사람에게는 일행의 몫을 뺀 만큼만 연다. 새로 고친 사람이 돌아오는 중이면 끝까지 열어 둔다:
   * 일행의 몫에 앉았던 사람도 제자리로 와야 한다. 그 짧은 틈에는 남이 그 몫에 앉을 수 있다
   */
  override hasReachedMaxClients(): boolean {
    if (super.hasReachedMaxClients()) return true;
    const returning = [...this.#seats.values()].some(({ yielded }) => yielded);
    const spare = this.#trip ? 0 : this.spare;
    return !this.#welcome && !returning && this.#occupied >= this.maxClients - spare;
  }

  /** 매치메이커가 이 방을 고를지 정한다. 스스로 잠기기는 하지만, 한 사람만 나가도 다시 열려 버린다 */
  #gate(): void {
    if (this.hasReachedMaxClients()) void this.lock();
    else void this.unlock();
  }

  /** 일행을 따라오는 사람의 자리를 잡는다. 다른 방이 부른다. 꽉 찼으면 없다 */
  async admit(passport: Passport): Promise<string | undefined> {
    const sessionId = generateId();
    // 자리가 있는지는 부르자마자 따진다. 기다리는 사이에 남이 그 몫을 쓰지 못한다
    this.#welcome = true;
    // biome-ignore lint/complexity/useLiteralKeys: 위와 같다
    const kept: Promise<boolean> = this['_reserveSeat'](sessionId, {}, passport);
    this.#welcome = false;
    if (!(await kept)) return undefined;
    this.#gate();
    return sessionId;
  }

  /** 다른 채널에 있는 일행 곁의 자리를 잡아 준다. 옮기는 것은 새 접속이 권한을 가져가며 끝난다 */
  async #follow(sessionId: string, message: unknown): Promise<FollowReply> {
    const seat = this.#seats.get(sessionId);
    const parsed = FollowMessage.safeParse(message);
    if (!seat || !parsed.success || !this.desk) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    const mate = this.desk.parties.matesOf(seat.id).find(({ name }) => name === parsed.data.name);
    if (!mate?.post || mate.post === this.#post) return BAD;
    const room = await matchMaker.driver.findOne({ roomId: mate.post.room() });
    // 다른 지역은 걸어서가 아니라 차로 간다
    if (room?.name !== this.roomName) return BAD;
    const passport: Passport = { ...(await this.#passportOf(seat, this.roomName)), beside: mate.id };
    const kept: string | undefined = await matchMaker
      .remoteRoomCall<ZoneRoom>(room.roomId, 'admit', [passport])
      .catch(() => undefined);
    if (!kept) return { ok: false, reason: 'full' };
    return { ok: true, seat: matchMaker.buildSeatReservation(room, kept) };
  }

  /** 이 사람이 다른 방에 들고 갈 것 */
  async #passportOf({ id, camperId, look, player, blocked }: Seat, zoneId: string): Promise<Passport> {
    // 길 위에서는 남의 차에 탄 사람의 차가 상태에 없다
    const access = await this.desk?.accessOf(camperId);
    return {
      character: { id, name: player.name, look, room: this.roomId, zoneId },
      camper: { id: camperId, access: access ?? 'solo' },
      blocked: [...blocked],
    };
  }

  /** 시험이 방을 옮기는 단계마다 끼어드는 곳 */
  protected async reached(_step: Step): Promise<void> {}

  /** 내 차에서 목적지를 고른다. 함께 탄 사람이 있으면 먼저 묻는다 */
  #travel(sessionId: string, message: unknown): TravelReply {
    const seat = this.#acting(sessionId);
    const parsed = TravelMessage.safeParse(message);
    if (!seat || !parsed.success || !this.desk?.lands[parsed.data.to] || this.#trip) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    const { own } = seat.player;
    if (seat.player.home !== own || !settledIn(seat)) return { ok: false, reason: 'far' };
    if (this.#departures.has(own)) return BAD;
    const { to } = parsed.data;
    const ends = performance.now() + this.boardingFor;
    this.#departures.set(own, { to, ready: new Set([seat.id]), asked: new Set(), ends });
    this.#wait(own);
    return { ok: true };
  }

  /** 함께 떠나도 좋다 */
  #ready(sessionId: string): TravelReply {
    const seat = this.#acting(sessionId);
    const departure = seat && this.#departures.get(seat.player.home);
    if (!departure) return BAD;
    departure.ready.add(seat.id);
    this.#wait(seat.player.home);
    return { ok: true };
  }

  /** 주인이 떠나기를 그만둔다 */
  #stay(sessionId: string): TravelReply {
    const own = this.#acting(sessionId)?.player.own;
    if (!own || !this.#departures.has(own)) return BAD;
    this.#callOff(own);
    return { ok: true };
  }

  #callOff(key: string): void {
    this.#departures.delete(key);
    this.#stayed(key);
  }

  /** 새로 탄 사람에게도 묻는다. 모두 좋다고 했거나 때가 되면 떠나고, 주인이 내리면 그만둔다 */
  #wait(key: string): void {
    const departure = this.#departures.get(key);
    if (!departure) return;
    const riders = this.#aboard(key);
    const [driver] = riders;
    if (driver?.player.own !== key) {
      this.#callOff(key);
      return;
    }
    const { to, ready, asked, ends } = departure;
    const left = Math.max(0, Math.round(ends - performance.now()));
    for (const { client } of riders)
      if (!asked.has(client.sessionId))
        client.send('departing', { to, driver: driver.player.name, left } satisfies Departing);
    departure.asked = new Set(riders.map(({ client }) => client.sessionId));
    if (left === 0 || riders.every(({ id }) => ready.has(id))) void this.#depart(key);
  }

  #stayed(key: string): void {
    for (const { client } of this.#aboard(key)) client.send('staying');
  }

  /** 차 안에 다 들어와 있고 이어져 있는 사람들. 주인이 먼저다 */
  #aboard(key: string): Seat[] {
    return [...this.#seats.values()]
      .filter((seat) => seat.player.home === key && settledIn(seat) && !seat.yielded)
      .filter(({ client }) => this.clients.includes(client))
      .sort((a, b) => Number(b.player.own === key) - Number(a.player.own === key))
      .slice(0, VAN_SIZE);
  }

  /**
   * 차가 떠난다 (docs/design/03-architecture.md §5.5). 길 위의 방과 자리를 먼저 잡고, 그다음 한 트랜잭션으로 모두를 옮긴다.
   * 그 앞에서 어긋나면 아무 일도 없던 것이고, 그 뒤로는 무슨 일이 있어도 도착할 곳에서 깬다
   */
  async #depart(key: string): Promise<void> {
    const departure = this.#departures.get(key);
    if (!departure || !this.desk || !this.#camp) return;
    const riders = this.#aboard(key);
    const [driver] = riders;
    const start = this.desk.lands[departure.to]?.start;
    // 기다리는 사이에 주인이 내렸거나 끊겼다
    if (driver?.player.own !== key || !start) return this.#callOff(key);
    this.#departures.delete(key);
    const { to } = departure;
    for (const rider of riders) rider.boarding = true;
    let [asked, left] = [false, false];
    try {
      await this.reached('chosen');
      // 이미 하던 일은 마저 끝낸다
      await Promise.allSettled(
        riders.flatMap(({ arranging, painting, saving }) => [arranging, painting, saving]),
      );
      const landing = await openRoad(to, await this.#rideOf(this.#camp, key, driver.id, riders, to, true));
      await this.reached('opened');
      asked = landing !== undefined;
      left =
        landing !== undefined &&
        (await this.desk.depart(riders, landing.room, { zoneId: to, x: start.x, z: start.z }));
      if (left && landing) {
        await this.reached('left');
        this.#sendOff(riders, landing);
      }
    } catch (error) {
      console.error('차가 떠나지 못했다:', error instanceof Error ? error.message : error);
      // 저장소가 옮겼는지 알 수 없으면 끊는다. 다시 이으면 있어야 할 곳으로 간다
      if (asked) {
        for (const rider of riders) this.#send(rider);
        return;
      }
    }
    if (left) return;
    for (const rider of riders) rider.boarding = false;
    this.#stayed(key);
  }

  async #rideOf(
    camp: Campground,
    key: string,
    owner: string,
    riders: readonly Seat[],
    to: ZoneId,
    whole: boolean,
  ): Promise<Ride> {
    const at = camp.xOf(this.state.campers.get(key)?.spot ?? LOT);
    const passports = await Promise.all(
      riders.map(async (rider): Promise<Passport> => {
        const body = bodyOf(moverOf(rider.player));
        const aboard = { owner, body: { ...body, x: body.x - at, fromX: body.fromX - at } };
        return { ...(await this.#passportOf(rider, to)), aboard };
      }),
    );
    if (!whole) return { riders: passports };
    const van = passports.find(({ character }) => character.id === owner) ?? this.#carried?.van;
    return { riders: passports, ...(van && { van: { character: van.character, camper: van.camper } }) };
  }

  /** 자리를 건넨다. 제때 옮겨 가지 못한 사람은 끊어, 처음부터 다시 잇게 한다 */
  #sendOff(riders: readonly Seat[], { seats }: Landing): void {
    riders.forEach((rider, i) => {
      rider.client.send('board', seats[i]);
      this.clock.setTimeout(() => this.#send(rider), CROSSING);
    });
  }

  /** 다른 곳에서 이어야 할 접속을 끊는다 */
  #send(seat: Seat): void {
    const { sessionId } = seat.client;
    if (this.#seats.get(sessionId) === seat) this.#evict(sessionId, seat, MOVED);
  }

  /** 다른 방에서 차가 온다. 차를 세우고 모두의 자리를 잡는다. 모두 앉을 수 없으면 없다 */
  async receive({ van, riders }: Ride): Promise<string[] | undefined> {
    const [camp, { desk }] = [this.#camp, this];
    if (!camp || !desk) return undefined;
    if (this.#trip && van) this.#carried = { van };
    const [layout, outside] = await Promise.all([
      van ? desk.layoutOf(van.camper.id) : [],
      van && desk.outsideOf(van.camper.id),
    ]);
    if (this.#occupied + riders.length > this.maxClients) return undefined;
    if (van && outside && !camp.keyOf(van.character.id)) {
      const { id, name } = van.character;
      const key = camp.arrive({
        id,
        camperId: van.camper.id,
        name,
        access: van.camper.access,
        layout,
        ...outside,
      });
      // 주인이 끝내 오지 않으면 떠난 차와 같이 치운다
      camp.leave(id, performance.now());
      void this.#fill(camp, key);
      this.#makeRoom(camp);
    }
    const kept = await Promise.all(riders.map((rider) => this.admit(rider)));
    return kept.every((one) => one !== undefined) ? kept : undefined;
  }
  /** 길 위의 방이 태운 차. 주인이 끊겨도 차는 도착한다 */
  #carried: Pick<Ride, 'van'> | undefined;

  /** 구경을 건너뛴다. 차 주인만 */
  #skip(sessionId: string): TravelReply {
    const seat = this.#acting(sessionId);
    if (!seat || !this.#trip || !seat.player.own) return BAD;
    this.#trip.ends = performance.now();
    void this.#arrive(this.#trip);
    return { ok: true };
  }

  /** 닿았다. 이어져 있는 사람을 모두 보낸다. 늦게 돌아온 사람이 있으면 다시 불린다 */
  async #arrive(trip: { readonly to: ZoneId; landed?: string }): Promise<void> {
    const [key] = this.state.campers.keys();
    const owner = this.#carried?.van?.character.id;
    const riders = key === undefined ? [] : this.#aboard(key).filter(({ boarding }) => !boarding);
    if (!this.#camp || key === undefined || !owner || !riders.length) return;
    for (const rider of riders) rider.boarding = true;
    try {
      // 차는 한 번만 내려앉는다. 뒤에 오는 사람이 또 데려가면 같은 차가 두 채널에 선다
      const ride = await this.#rideOf(this.#camp, key, owner, riders, trip.to, trip.landed === undefined);
      const landing = await land(trip.to, ride, trip.landed);
      if (!landing) throw new Error('내릴 자리가 없다');
      trip.landed ??= landing.room;
      await this.reached('found');
      this.#sendOff(riders, landing);
    } catch (error) {
      // 다음 1초에 다시 한다
      console.error('도착하지 못했다:', error instanceof Error ? error.message : error);
      for (const rider of riders) rider.boarding = false;
    }
  }

  #unseat(sessionId: string, seat: Seat): void {
    this.state.players.delete(sessionId);
    this.#seats.delete(sessionId);
    for (const { sight } of this.#seats.values()) sight.forget(seat.player);
    this.#left.set(sessionId, seat);
    this.#camp?.leave(seat.id, performance.now());
    this.desk?.parties.leave(seat.id, this.#post, performance.now());
    this.clock.setTimeout(() => this.#left.delete(sessionId), LINGER);
  }

  /** 권한을 잃은 접속을 내보낸다. 이 방은 더 쓸 수 없으므로 저장하지 않는다 */
  #evict(sessionId: string, seat: Seat, code = TAKEN): void {
    this.#unseat(sessionId, seat);
    if (seat.yielded) return;
    if (seat.hold) seat.hold.reject(new Error('taken'));
    else seat.client.leave(code);
  }

  /** 저장소가 권한이 없다고 했다. 옮기는 중이면 스스로 내려놓은 것이다 */
  #lost(sessionId: string, seat: Seat): void {
    if (this.#seats.get(sessionId) === seat && !seat.boarding) this.#evict(sessionId, seat);
  }

  /** 옮기는 중인 사람은 아무것도 부탁하지 못한다 */
  #acting(sessionId: string): Seat | undefined {
    const seat = this.#seats.get(sessionId);
    return seat?.boarding ? undefined : seat;
  }

  /** 다른 방에서 온 소식. 같은 사람의 더 새로운 권한이 생겼으면 여기의 것은 끝났다 */
  readonly #hearLease = ({ id, epoch, room }: { id: string; epoch: number; room: string }): void => {
    this.#news.set(id, Math.max(epoch, this.#news.get(id) ?? 0));
    this.clock.setTimeout(() => {
      if (this.#news.get(id) === epoch) this.#news.delete(id);
    }, NEWS);
    for (const [sessionId, seat] of this.#seats)
      if (seat.id === id && seat.epoch < epoch) this.#evict(sessionId, seat);
    // 차도 주인을 따라 그 채널로 갔다. 5분을 기다리지 않는다
    // 길 위의 차는 주인이 먼저 내려도 남은 사람을 태우고 있다
    const key = room !== this.roomId && !this.#trip && this.#camp?.keyOf(id);
    if (key && this.#camp) this.#clear(this.#camp, key);
  };

  /** 1초마다: 주인이 오래전에 떠난 차를 치우고, 난 자리를 주차장의 차에게 준다 */
  #tidy(camp: Campground): void {
    this.desk?.parties.tidy(performance.now(), this.tidyAfter);
    if (this.#trip) return;
    for (const key of camp.overdue(performance.now(), this.tidyAfter)) this.#clear(camp, key);
    const occupied = new Set(Array.from(this.#seats.values(), ({ player }) => player.home));
    if (camp.promote((key) => occupied.has(key))) this.#makeRoom(camp);
  }

  /** 안에 있던 사람을 문 앞에 세우고 차를 치운다 */
  #clear(camp: Campground, key: string): void {
    const door = camp.home(key)?.door;
    camp.remove(key);
    this.#filling.delete(key);
    for (const { player, boarding } of this.#seats.values())
      if (door && player.home === key && !boarding) this.#stand(camp, player, { x: door.x, z: door.outside });
  }

  /** 새로 선 차에 깔린 사람은 가장 가까운 빈 곳으로 비킨다 */
  #makeRoom(camp: Campground): void {
    for (const { player } of this.#seats.values())
      if (player.home === '' && !this.#rooted(camp, player))
        this.#stand(camp, player, footing(moverOf(player)));
  }

  /** 선 자리가 비어 있는지. 쉬는 사람은 앉은 것도 아직 있어야 한다 */
  #rooted(camp: Campground, player: Player): boolean {
    const mover = moverOf(player);
    const { x, z } = footing(mover);
    return free(camp.street, x, z) && this.#propped(camp, mover);
  }

  #propped(camp: Campground, mover: Mover): boolean {
    return !mover.resting || camp.perches(mover.home).some((perch) => sitsAt(perch, mover));
  }

  #stand(camp: Campground, player: Player, from: { readonly x: number; readonly z: number }): void {
    const others = [...this.state.players.values()].filter((other) => other !== player);
    const { x, z } = openSpot(camp.street, from, others);
    copyBody(player, bodyOf(standing(x, z, player.heading)));
  }

  /** 자리를 저장한다. 한 사람의 저장은 차례로 한다: 앞의 것이 늦게 닿아 새 자리를 덮지 않게 한다 */
  #save(seat: Seat, leaving = false): Promise<void> {
    seat.saving = seat.saving.then(async () => {
      const place = this.#placeOf(seat.player);
      const { kept } = seat;
      const same = place.x === kept.x && place.z === kept.z && place.zoneId === kept.zoneId;
      if (same && !leaving) return;
      try {
        if (await this.desk?.savePlace(seat.id, seat.epoch, place, leaving)) seat.kept = place;
        else this.#lost(seat.client.sessionId, seat);
      } catch (error) {
        // 다음 차례에 다시 저장한다
        console.error('자리를 저장하지 못했다:', error instanceof Error ? error.message : error);
      }
    });
    return seat.saving;
  }

  /** 집 안에 있으면 문 앞으로 적는다. 차 안의 자리는 저장하지 않는다 */
  #placeOf(player: Player): Place {
    // 길 위에서는 언제 꺼져도 도착할 곳에서 깬다
    const start = this.#trip && this.desk?.lands[this.#trip.to]?.start;
    if (this.#trip && start)
      return { zoneId: this.#trip.to, x: Math.fround(start.x), z: Math.fround(start.z) };
    const { within, home } = player;
    const { x, z } = footing(moverOf(player));
    const door = this.#camp?.home(home)?.door;
    // 저장소의 열은 32비트다. 줄여서 견주어야 서 있는 사람을 다시 쓰지 않는다
    const at = within > 0 && door ? { x: door.x, z: door.outside } : { x, z };
    return { zoneId: this.roomName, x: Math.fround(at.x), z: Math.fround(at.z) };
  }

  #chat(sessionId: string, message: unknown): ChatReply {
    const seat = this.#seats.get(sessionId);
    const parsed = ChatMessage.safeParse(message);
    const text = parsed.success ? clean(parsed.data.text) : undefined;
    if (!seat || !text) return BAD;
    const now = performance.now();
    if (!seat.paces.talk.take(now)) return FAST;
    const heard =
      parsed.data?.channel === 'party'
        ? this.desk?.parties.tell(seat.id, mask(text))
        : this.#tell(seat, 'chat', { from: sessionId, text: mask(text) });
    if (!heard) return BAD;
    seat.said = [...seat.said, { at: now, text, heard }].slice(-RECALL.lines);
    return { ok: true };
  }

  /** 다른 방의 일행에게서 오는 소식도 이리로 온다 */
  readonly #post: Post = {
    // 번호는 방이 만들어진 뒤에 붙는다
    room: () => this.roomId,
    hear: (id, speaker, said) => {
      const seat = this.#seatOf(id);
      if (!seat || seat.blocked.has(speaker)) return false;
      // 끊겨서 몸만 남은 사람은 듣지 못한다
      if (!this.clients.includes(seat.client)) return false;
      seat.client.send('party', said);
      return true;
    },
    changed: (ids) => {
      for (const seat of this.#seats.values()) if (ids.has(seat.id)) this.#gather(seat);
    },
  };

  #seatOf(id: string): Seat | undefined {
    return [...this.#seats.values()].find((seat) => seat.id === id);
  }

  /** 이 사람의 일행과, 들어갈 수 있는 일행의 차를 상태에 적는다 */
  #gather({ id, player }: Seat): void {
    const mates = this.desk?.parties.matesOf(id) ?? [];
    player.party = partyCode(
      mates.map(({ id, name, post }) => {
        const here = post === this.#post ? this.#seatOf(id)?.client.sessionId : undefined;
        return { where: here ? 'here' : post ? 'away' : 'off', id: here ?? '', name };
      }),
    );
    player.mates = mates.flatMap((mate) => this.#camp?.keyOf(mate.id) ?? []).join(' ');
  }

  /** 함께 다니자고 부른다 */
  #invite(sessionId: string, message: unknown): PartyReply {
    const seat = this.#seats.get(sessionId);
    const parsed = AboutMessage.safeParse(message);
    const target = parsed.success ? this.#seats.get(parsed.data.id) : undefined;
    if (!seat || !target || !this.desk) return BAD;
    const now = performance.now();
    if (!seat.paces.ask.take(now)) return FAST;
    // 가렸다는 것을 알리지 않는다
    if (target.blocked.has(seat.id)) return { ok: true };
    const { parties } = this.desk;
    const asked = parties.invite(seat.id, target.id, now);
    const joined = parties.matesOf(seat.id).some(({ id }) => id === target.id);
    if (asked === 'ok' && !joined && this.clients.includes(target.client))
      target.client.send('invited', { from: sessionId, name: seat.player.name });
    return answered(asked);
  }

  #answer(sessionId: string, message: unknown): PartyReply {
    const seat = this.#seats.get(sessionId);
    const parsed = AnswerMessage.safeParse(message);
    // 부른 사람이 그사이 새로 고쳤어도 옛 접속 번호로 찾는다
    const host = parsed.success ? this.#target(seat, parsed.data.id) : undefined;
    if (!seat || !parsed.success || !this.desk) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    if (!host) return answered('late');
    if (parsed.data.yes) return answered(this.desk.parties.accept(seat.id, host.id, performance.now()));
    this.desk.parties.decline(seat.id, host.id);
    return { ok: true };
  }

  /** 일행을 떠난다 */
  #part(sessionId: string): PartyReply {
    const seat = this.#seats.get(sessionId);
    return seat && this.desk?.parties.quit(seat.id) ? { ok: true } : BAD;
  }

  /** 말과 같은 몫을 쓴다: 감정표현으로도 도배할 수 없다 */
  #emote(sessionId: string, message: unknown): ChatReply {
    const seat = this.#seats.get(sessionId);
    const parsed = EmoteMessage.safeParse(message);
    if (!seat || !parsed.success) return BAD;
    if (!seat.paces.talk.take(performance.now())) return FAST;
    this.#tell(seat, 'emote', { from: sessionId, kind: parsed.data.kind });
    return { ok: true };
  }

  /**
   * 한 사람의 말이나 감정표현을, 그 사람이 보이고 벽으로 막히지 않고 가리지 않은 사람들에게 전한다.
   * 본인도 다듬은 것을 받는다. 받은 사람들의 번호를 돌려준다
   */
  #tell(speaker: Seat, type: 'chat' | 'emote', what: Said | Emoted): Set<string> {
    const heard = new Set<string>();
    for (const client of this.clients) {
      const listener = this.#seats.get(client.sessionId);
      if (!listener) continue;
      const near = listener === speaker || listener.sight.seen.has(speaker.player);
      if (!near || listener.blocked.has(speaker.id)) continue;
      if (!together(listener.player, speaker.player)) continue;
      client.send(type, what);
      heard.add(listener.id);
    }
    return heard;
  }

  /** 내가 지금 그 사람의 말을 가렸는지 */
  #about(sessionId: string, message: unknown): PersonReply {
    const seat = this.#seats.get(sessionId);
    const parsed = AboutMessage.safeParse(message);
    const target = parsed.success && this.#target(seat, parsed.data.id);
    if (!seat || !target) return BAD;
    return { ok: true, blocked: seat.blocked.has(target.id) };
  }

  async #block(sessionId: string, message: unknown): Promise<PersonReply> {
    const seat = this.#seats.get(sessionId);
    const parsed = BlockMessage.safeParse(message);
    const target = parsed.success && this.#target(seat, parsed.data.id);
    if (!seat || !target || !this.desk) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    const { on } = parsed.data;
    await this.desk.setBlocked(seat.id, target.id, on);
    if (on) seat.blocked.add(target.id);
    else seat.blocked.delete(target.id);
    return { ok: true, blocked: on };
  }

  async #report(sessionId: string, message: unknown): Promise<PersonReply> {
    const seat = this.#seats.get(sessionId);
    const parsed = ReportMessage.safeParse(message);
    const target = parsed.success && this.#target(seat, parsed.data.id);
    if (!seat || !target || !this.desk) return BAD;
    const now = performance.now();
    if (!seat.paces.report.take(now)) return FAST;
    await this.desk.fileReport({
      reporterId: seat.id,
      targetId: target.id,
      zoneId: this.roomName,
      reason: parsed.data.reason,
      // 듣지 않은 말은 붙이지 않는다. 남의 집 안에서 한 말이 새지 않게 한다
      said: target.said
        .filter(({ at, heard }) => now - at < RECALL.ms && heard.has(seat.id))
        .map(({ at, text }) => ({ at: new Date(Date.now() - (now - at)).toISOString(), text })),
    });
    return { ok: true, blocked: seat.blocked.has(target.id) };
  }

  /** 내 가방과 창고에 든 것 */
  async #items(sessionId: string): Promise<ItemReply> {
    const seat = this.#seats.get(sessionId);
    if (!seat || !this.desk) return BAD;
    if (!seat.paces.stow.take(performance.now())) return FAST;
    return { ok: true, ...(await this.desk.holdingsOf(actorOf(seat))) };
  }

  /** 가방과 창고 사이로 옮긴다. DB가 받아들인 뒤에야 답한다. 답이 사라지면 같은 opId로 다시 부탁하면 된다 */
  async #stow(sessionId: string, message: unknown): Promise<ItemReply> {
    const seat = this.#acting(sessionId);
    const parsed = StowMessage.safeParse(message);
    if (!seat || !parsed.success || !this.desk) return BAD;
    if (!seat.paces.stow.take(performance.now())) return FAST;
    if (!this.reachesStorage(seat.player)) return { ok: false, reason: 'far' };
    const done = await this.desk.stow(actorOf(seat), parsed.data);
    if (done.ok) return { ok: true, ...(await this.desk.holdingsOf(actorOf(seat))) };
    if (done.reason !== 'lost') return { ok: false, reason: done.reason };
    this.#lost(sessionId, seat);
    return BAD;
  }

  /** 내 가방과 길가의 나눔 상자 사이로 옮긴다. 누구의 상자든 된다. 누가 먼저 집었는지는 저장소가 가린다 */
  async #share(sessionId: string, message: unknown): Promise<ItemReply> {
    const seat = this.#acting(sessionId);
    const parsed = ShareMessage.safeParse(message);
    const [camp, { desk }] = [this.#camp, this];
    if (!seat || !parsed.success || !desk || !camp) return BAD;
    if (!seat.paces.stow.take(performance.now())) return FAST;
    const { at, ...what } = parsed.data;
    const box = camp.camperIdOf(at);
    if (!box || !this.reachesBox(seat.player, at)) return { ok: false, reason: 'far' };
    const done = await desk.share(actorOf(seat), { ...what, box });
    // 남이 먼저 집어 가 못 집었어도 지금 든 것을 다시 보인다
    await this.#fill(camp, at);
    if (!done.ok) {
      if (done.reason !== 'lost') return { ok: false, reason: done.reason };
      this.#lost(sessionId, seat);
      return BAD;
    }
    const held = await desk.holdingsOf(actorOf(seat));
    // 상태보다 묵은 것을 답하지 않게 보내는 순간에 읽는다
    return { ok: true, ...held, box: this.state.campers.get(at)?.box ?? '' };
  }

  /** 상자 속을 저장소에서 읽어 보인다. 한 상자는 차례로 읽어, 먼저 읽은 묵은 것이 새것을 덮지 않게 한다 */
  #fill(camp: Campground, key: string): Promise<void> {
    const next = (this.#filling.get(key) ?? Promise.resolve()).then(async () => {
      const box = camp.camperIdOf(key);
      if (!box || !this.desk) return;
      try {
        camp.fill(key, boxCode(await this.desk.boxOf(box)));
      } catch (error) {
        // 다음에 누가 만질 때 다시 읽는다
        console.error('나눔 상자를 읽지 못했다:', error instanceof Error ? error.message : error);
      }
    });
    this.#filling.set(key, next);
    return next;
  }

  protected reachesBox(player: Player, key: string): boolean {
    return player.home === '' && this.#camp?.boxNear(footing(moverOf(player))) === key;
  }

  /** 가구를 놓고 옮기고 치운다. 배치의 규칙은 저장소가 최신 배치로 따지고, 방은 사람만 살핀다 */
  async #arrange(sessionId: string, act: Arranging['act'], message: unknown): Promise<ItemReply> {
    const seat = this.#acting(sessionId);
    const what = arrangingOf(act, message);
    if (!seat || !what) return BAD;
    if (!seat.paces.stow.take(performance.now())) return FAST;
    const done = seat.arranging.then(() => this.#rearrange(sessionId, seat, what));
    seat.arranging = done.catch(() => {});
    return done;
  }

  async #rearrange(sessionId: string, seat: Seat, what: Arranging): Promise<ItemReply> {
    const [camp, { desk }] = [this.#camp, this];
    // 줄을 선 사이에 나갔거나 문밖으로 나섰을 수 있다
    if (!camp || !desk || this.#seats.get(sessionId) !== seat) return BAD;
    if (!this.reachesStorage(seat.player)) return { ok: false, reason: 'far' };
    const { own } = seat.player;
    if (this.#crowded(camp, own, what)) return { ok: false, reason: 'person' };
    const done = await desk.arrange(actorOf(seat), what);
    const still = this.#seats.get(sessionId) === seat;
    if (!done.ok) {
      if (done.reason !== 'lost') return { ok: false, reason: done.reason };
      this.#lost(sessionId, seat);
      return BAD;
    }
    // 그사이 새 접속이 왔으면 그쪽이 읽은 배치가 맞다
    if (still) {
      camp.furnish(own, done.layout);
      this.#untangle(camp, own);
    }
    return { ok: true, ...(await desk.holdingsOf(actorOf(seat))) };
  }

  /** 새로 놓일 자리에 사람이 서 있거나, 놓으면 갇히는지 */
  #crowded(camp: Campground, key: string, what: Arranging): boolean {
    if (what.act === 'remove') return false;
    const { column, row, turn } = what;
    const now = camp.layoutOf(key);
    const next =
      what.act === 'place'
        ? [...now, { id: 0, kind: what.item, column, row, turn }]
        : (moved(now, what.id, what) ?? now);
    return this.#caught(camp, key, next).length > 0;
  }

  /** 이 배치에서 가구에 끼이거나 문으로 나갈 수 없는 사람들. 문을 지나는 사람은 스스로 걷는다 */
  #caught(camp: Campground, key: string, layout: readonly Piece[]): Player[] {
    const spot = this.state.campers.get(key)?.spot;
    const inside = Array.from(this.#seats.values(), ({ player }) => player).filter(
      (player) => player.home === key && player.within === 1 && player.way === 0,
    );
    if (spot === undefined || !inside.length) return [];
    const walk = new Walk(floorplan(layout, camp.xOf(spot)));
    return inside.filter((player) => {
      const { x, z } = footing(moverOf(player));
      return !walk.has(x, z);
    });
  }

  /** 저장하는 사이에 그 자리로 걸어 들어간 사람은 문 안쪽으로 비킨다 */
  #untangle(camp: Campground, key: string): void {
    const door = camp.home(key)?.door;
    if (!door) return;
    for (const player of this.#caught(camp, key, camp.layoutOf(key)))
      copyBody(player, bodyOf(standing(door.x, door.inside, player.heading, door.floor, 1, key)));
    // 앉아 있던 가구가 옮겨 간 사람은 제자리에서 일어선다
    for (const { player } of this.#seats.values()) {
      const mover = moverOf(player);
      if (player.home !== key || this.#propped(camp, mover)) continue;
      const { x, z } = footing(mover);
      copyBody(player, bodyOf(standing(x, z, player.heading, door.floor, 1, key)));
    }
  }

  /** 창고와 가구는 자기 차 안에서만 만진다 */
  protected reachesStorage(player: Player): boolean {
    return indoors(player) && player.home === player.own;
  }

  /** 내 차에 들어올 수 있는 사람을 정한다. 이미 들어와 있는 사람은 그대로 있고, 내보냈던 사람은 풀린다 */
  async #access(sessionId: string, message: unknown): Promise<CamperReply> {
    const seat = this.#acting(sessionId);
    const parsed = AccessMessage.safeParse(message);
    if (!seat || !parsed.success || !this.desk || !this.#camp) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    const { to } = parsed.data;
    if (!(await this.desk.setCamper(actorOf(seat), { access: to }))) {
      this.#lost(sessionId, seat);
      return BAD;
    }
    this.#camp.setAccess(seat.player.own, to);
    this.#remind();
    return { ok: true };
  }

  /** 내 차를 칠한다 */
  #paint(sessionId: string, message: unknown): Promise<CamperReply> {
    const parsed = PaintMessage.safeParse(message);
    if (!parsed.success) return Promise.resolve(BAD);
    const { colors, decals } = parsed.data.to;
    const paint: Paint = { colors, decals };
    return this.#dress(sessionId, { paint }, (camp, own) => camp.repaint(own, paint));
  }

  /** 지붕 짐, 어닝, 마당, 전구를 정한다. 의자가 놓일 자리에 선 사람은 옆으로 비킨다 */
  #outfit(sessionId: string, message: unknown): Promise<CamperReply> {
    const parsed = OutfitMessage.safeParse(message);
    if (!parsed.success) return Promise.resolve(BAD);
    const { roof, awning, yard, lights } = parsed.data.to;
    const exterior: Exterior = { roof, awning, yard, lights };
    return this.#dress(sessionId, { exterior }, (camp, own) => {
      camp.outfit(own, exterior);
      this.#makeRoom(camp);
    });
  }

  /** 겉모습을 저장하고 보인다. 값이 드는 일이 아니라 어디서 부탁해도 되고, 여러 번 부탁해도 결과가 같다 */
  async #dress(
    sessionId: string,
    what: { paint: Paint } | { exterior: Exterior },
    show: (camp: Campground, own: string) => void,
  ): Promise<CamperReply> {
    const seat = this.#acting(sessionId);
    const [camp, { desk }] = [this.#camp, this];
    if (!seat || !desk || !camp) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    // 두 번 잇달아 바꾸면 나중 것이 남게 차례로 저장한다
    const done = seat.painting.then(() => desk.setCamper(actorOf(seat), what));
    seat.painting = done.catch(() => {});
    if (!(await done)) {
      this.#lost(sessionId, seat);
      return BAD;
    }
    show(camp, seat.player.own);
    return { ok: true };
  }

  /** 내 차에 있는 손님을 문밖으로 걸어 나가게 한다. 출입을 다시 정할 때까지 돌아오지 못한다 */
  #kick(sessionId: string, message: unknown): CamperReply {
    const seat = this.#seats.get(sessionId);
    const parsed = KickMessage.safeParse(message);
    const target = parsed.success ? this.#seats.get(parsed.data.id) : undefined;
    if (!seat || !target || target.id === seat.id || !this.#camp) return BAD;
    // 달리는 차에서는 내보낼 곳이 없다
    if (this.#trip || target.boarding) return BAD;
    const { player } = target;
    if (player.home === '' || player.home !== seat.player.own) return BAD;
    if (!seat.paces.ask.take(performance.now())) return FAST;
    this.#camp.bar(player.home, target.id);
    this.#remind();
    // 나가던 사람은 마저 나간다. 막 들어오던 사람은 들어온 셈 치고 돌려세운다
    if (player.way < 0) return { ok: true };
    const { heading, home } = player;
    const { x, z } = footing(moverOf(player));
    const y = this.#camp.home(home)?.door.floor ?? player.y;
    const passing = { x, z, way: -1 } as const;
    copyBody(player, bodyOf({ ...standing(x, z, heading, y, 1, home), gait: 'walk', passing }));
    return { ok: true };
  }

  /** 의자나 침대나 차의 옆면에 자리를 잡는다. 한 자리에는 먼저 부탁한 한 사람만 앉는다. 걸으면 일어선다 */
  #rest(sessionId: string, message: unknown): RestReply {
    const seat = this.#acting(sessionId);
    const parsed = RestMessage.safeParse(message);
    if (!seat || !parsed.success || !this.#camp) return BAD;
    if (!seat.paces.rest.take(performance.now())) return FAST;
    const { player } = seat;
    const mover = moverOf(player);
    const perch = this.#camp.perches(player.home).find(({ id }) => id === parsed.data.at);
    if (!perch || !canRest(mover) || !reaches(perch, footing(mover))) return { ok: false, reason: 'far' };
    for (const other of this.state.players.values())
      if (other !== player && other.home === player.home && sitsAt(perch, other))
        return { ok: false, reason: 'taken' };
    copyBody(player, bodyOf(settled(mover, perch)));
    return { ok: true };
  }

  /** 저마다 자기를 내보낸 차를 안다. 그래야 예측도 그 문을 벽으로 본다 */
  #remind(): void {
    for (const { id, player } of this.#seats.values()) player.barred = this.#camp?.barredFrom(id) ?? '';
  }

  /** 나 아닌 사람. 방금 나갔어도 찾는다 */
  #target(seat: Seat | undefined, id: string): Seat | undefined {
    const target = this.#seats.get(id) ?? this.#left.get(id);
    return target?.id === seat?.id ? undefined : target;
  }

  /** 저마다 가까운 사람만 받게 한다 */
  #look(): void {
    const { players } = this.state;
    for (const { sessionId, view } of this.clients) {
      const seat = this.#seats.get(sessionId);
      if (!seat || !view) continue;
      seat.sight.look(
        seat.player,
        players.values(),
        (who) => view.add(who),
        (who) => view.remove(who),
        (who) => walled(seat.player, who, this.state.campers.get(who.home)?.spot === LOT),
      );
    }
  }

  #tick(dt: number, camp: Campground): void {
    for (const [id, seat] of this.#seats) {
      if (seat.boarding) continue;
      const inputs = this.inputs.get(id);
      let credit = Math.min(CATCH_UP, seat.credit + REFILL);
      for (; credit >= 1; credit--) {
        const command: Command | undefined = inputs.next();
        if (!command) break;
        seat.quiet = 0;
        advance(seat.player, command, dt, camp.placeFor(seat.player));
      }
      seat.credit = credit;
      // 끊겼거나 창을 가려 입력이 없는 사람. 달리던 모습으로 굳지 않게 세우고, 지나던 문은 마저 지난다
      if (++seat.quiet > CATCH_UP) advance(seat.player, STILL, dt, camp.placeFor(seat.player));
      // 따라잡을 수 없는 만큼은 버린다. 남겨 두면 그만큼 계속 늦는다
      if (inputs.size > CATCH_UP) inputs.take(inputs.size - CATCH_UP);
    }
  }
}

function arrangingOf(act: Arranging['act'], message: unknown): Arranging | undefined {
  const what = {
    place: () => PlaceMessage.transform((m) => ({ act: 'place', ...m }) as const).safeParse(message),
    move: () => MoveMessage.transform((m) => ({ act: 'move', ...m }) as const).safeParse(message),
    remove: () => RemoveMessage.transform((m) => ({ act: 'remove', ...m }) as const).safeParse(message),
  }[act]();
  return what.data;
}

const answered = (asked: Asked): PartyReply => (asked === 'ok' ? { ok: true } : { ok: false, reason: asked });

const actorOf = ({ id, camperId, epoch }: Seat): Actor => ({ characterId: id, camperId, epoch });

/** 차 안에 다 들어와 있다. 문을 지나는 중이 아니다 */
const settledIn = ({ player }: Seat): boolean => player.within === 1 && player.way === 0;

export type Zone = new () => ZoneRoom;

const refuse = (reason: string): ServerError => new ServerError(ErrorCode.AUTH_FAILED, reason);

/** 토큰을 확인하고 저장소에 이어진 지역의 방. 토큰은 방이 만들어지기 전에 확인한다 */
export function staffed(Base: Zone, desk: Desk, zoneId: string): Zone {
  return class extends Base {
    protected override readonly desk = desk;

    static async onAuth(token: unknown): Promise<Passport> {
      const arrival = await desk.arrive(typeof token === 'string' ? token : '');
      if (!arrival.ok) throw refuse(arrival.reason);
      const { character, camper, blocked } = arrival;
      const passport = { character, camper, blocked };
      // 서버가 갑자기 꺼졌으면 사라진 방의 번호가 남아 있다
      const room = character.room && (await matchMaker.driver.findOne({ roomId: character.room }));
      if (room) {
        await matchMaker.remoteRoomCall(room.roomId, 'makeWay', [character.id]).catch(() => {});
        // 달리던 차로 돌아간다
        const kept: string | undefined =
          room.name === ROAD_ROOM
            ? await matchMaker.remoteRoomCall(room.roomId, 'admit', [passport]).catch(() => undefined)
            : undefined;
        if (kept) throw refuse(elsewhereCode({ seat: matchMaker.buildSeatReservation(room, kept) }));
      }
      if (character.zoneId !== zoneId) throw refuse(elsewhereCode({ zone: character.zoneId }));
      return passport;
    }
  };
}

/** 저장소에 이어진 길 위의 방. 서버가 잡아 준 자리로만 들어온다 */
export function offRoad(Base: Zone, desk: Desk): Zone {
  return class extends Base {
    protected override readonly desk = desk;

    static async onAuth(): Promise<never> {
      throw refuse('road');
    }
  };
}
