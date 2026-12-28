import type { Land } from '@caravan/content';
import type { ChatReply, Command, Emoted, PersonReply, Said } from '@caravan/shared';
import {
  advance,
  bodyOf,
  CHANNEL_SIZE,
  CHAT,
  copyBody,
  EMOTES,
  lookCode,
  MoveInput,
  OWNER,
  Player,
  REPORT_REASONS,
  standing,
  TICK_RATE,
  ZoneState,
} from '@caravan/shared';
import type { Client } from '@colyseus/core';
import { ErrorCode, Room, ServerError } from '@colyseus/core';
import { StateView } from '@colyseus/schema';
import { z } from 'zod';
import type { Arrival, Passport } from '../services/characters.ts';
import type { Report } from '../services/social.ts';
import { clean, mask, Pace } from '../systems/chat.ts';
import { Sight } from '../systems/sight.ts';
import { openSpot } from '../systems/spot.ts';

/** 늦게 몰려온 입력을 한 번에 따라잡는 한도, 틱. 이보다 오래 끊기면 그동안의 걸음은 없던 일이 된다 */
const CATCH_UP = 10;
/** 틱마다 쌓이는 몫. 1보다 조금 커야 시계가 빠른 컴퓨터의 입력이 쌓여 늦어지지 않는다 */
const REFILL = 1.02;

/** 다듬기 전의 글. 풀어 쓴 한글과 섞인 군더더기를 봐줄 만큼만 길다 */
const ChatMessage = z.object({ text: z.string().max(CHAT.length * 4) });
const EmoteMessage = z.object({
  kind: z
    .int()
    .min(0)
    .max(EMOTES.length - 1),
});
const AboutMessage = z.object({ id: z.string().max(64) });
const BlockMessage = AboutMessage.extend({ on: z.boolean() });
const ReportMessage = AboutMessage.extend({ reason: z.enum(REPORT_REASONS) });

/** 신고에 붙일 수 있게 들고 있는 말의 수와 시간, ms */
const RECALL = { lines: 10, ms: 10 * 60_000 };
/** 나간 사람도 이만큼은 신고할 수 있다, ms */
const LINGER = 5 * 60_000;
/** 메뉴를 열고 말을 가리는 부탁과 신고의 빈도. 횟수, ms */
const ASKS = [10, 10_000] as const;
const REPORTS = [3, 60_000] as const;

/** 들어와 있는 한 사람에 딸린 것. 상태에 넣지 않는다 */
interface Seat {
  readonly id: string;
  readonly player: Player;
  readonly sight: Sight<Player>;
  /** 말을 가린 사람들의 번호 */
  readonly blocked: Set<string>;
  /** 지금 처리해도 되는 입력의 수 */
  credit: number;
  readonly paces: { readonly talk: Pace; readonly ask: Pace; readonly report: Pace };
  /** 최근에 한 말과 그것을 들은 사람들 */
  said: { readonly at: number; readonly text: string; readonly heard: ReadonlySet<string> }[];
}

/** 방이 저장소에 부탁하는 일 */
export interface Desk {
  arrive(token: string): Promise<Arrival>;
  setBlocked(characterId: string, targetId: string, on: boolean): Promise<void>;
  fileReport(report: Report): Promise<void>;
}

const BAD = { ok: false, reason: 'bad' } as const;
const FAST = { ok: false, reason: 'fast' } as const;

const indoors = ({ within }: Player): boolean => within > 0.5;
const finite = (value: number): number => (Number.isFinite(value) ? value : 0);

/** 지역 하나의 한 채널. 이동은 모두 여기서 판정한다 */
export class ZoneRoom extends Room<{ state: ZoneState; input: MoveInput }> {
  override maxClients = CHANNEL_SIZE;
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
  protected readonly desk: Desk | undefined;
  /** 열쇠는 접속 번호 */
  readonly #seats = new Map<string, Seat>();
  /** 방금 나간 사람들. 신고할 때만 찾는다 */
  readonly #left = new Map<string, Seat>();

  override messages = {
    chat: ({ sessionId }: Client, message: unknown) => this.#chat(sessionId, message),
    emote: ({ sessionId }: Client, message: unknown) => this.#emote(sessionId, message),
    about: ({ sessionId }: Client, message: unknown) => this.#about(sessionId, message),
    block: ({ sessionId }: Client, message: unknown) => this.#block(sessionId, message),
    report: ({ sessionId }: Client, message: unknown) => this.#report(sessionId, message),
  };

  override onCreate({ land }: { land: Land }): void {
    this.#land = land;
    this.setFixedTimestep(({ dt }) => {
      this.#tick(dt, land);
      this.#look();
      this.broadcastPatch();
    }, TICK_RATE);
    // 상태는 틱이 끝나자마자 보낸다. 따로 도는 시계에 맡기면 빈 전송과 두 틱을 묶은 전송이 섞인다
    this.patchRate = null;
  }

  override onJoin(client: Client, _options: unknown, { character, blocked }: Passport): void {
    if (!this.#land) throw new Error('지역이 정해지지 않은 방이다');
    const { place, start } = this.#land;
    const { x, z } = openSpot(place.street, start, this.state.players.values());
    const player = new Player();
    copyBody(player, bodyOf(standing(x, z, start.heading)));
    player.name = character.name;
    player.look = lookCode(character.look);
    this.state.players.set(client.sessionId, player);
    this.#seats.set(client.sessionId, {
      id: character.id,
      player,
      sight: new Sight(),
      blocked: new Set(blocked),
      credit: CATCH_UP,
      paces: {
        talk: new Pace(CHAT.burst, CHAT.window),
        ask: new Pace(...ASKS),
        report: new Pace(...REPORTS),
      },
      said: [],
    });
    client.view = new StateView();
    client.view.add(player, OWNER);
  }

  override onLeave({ sessionId, view }: Client): void {
    const seat = this.#seats.get(sessionId);
    this.state.players.delete(sessionId);
    view?.dispose();
    if (!seat) return;
    this.#seats.delete(sessionId);
    for (const { sight } of this.#seats.values()) sight.forget(seat.player);
    this.#left.set(sessionId, seat);
    this.clock.setTimeout(() => this.#left.delete(sessionId), LINGER);
  }

  #chat(sessionId: string, message: unknown): ChatReply {
    const seat = this.#seats.get(sessionId);
    const parsed = ChatMessage.safeParse(message);
    const text = parsed.success ? clean(parsed.data.text) : undefined;
    if (!seat || !text) return BAD;
    const now = performance.now();
    if (!seat.paces.talk.take(now)) return FAST;
    const said: Said = { from: sessionId, text: mask(text) };
    const heard = this.#tell(seat, 'chat', said);
    seat.said = [...seat.said, { at: now, text, heard }].slice(-RECALL.lines);
    return { ok: true };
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
      if (indoors(listener.player) !== indoors(speaker.player)) continue;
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
      );
    }
  }

  #tick(dt: number, { place }: Land): void {
    for (const [id, seat] of this.#seats) {
      const inputs = this.inputs.get(id);
      let credit = Math.min(CATCH_UP, seat.credit + REFILL);
      for (; credit >= 1; credit--) {
        const command: Command | undefined = inputs.next();
        if (!command) break;
        advance(seat.player, command, dt, place);
      }
      seat.credit = credit;
      // 따라잡을 수 없는 만큼은 버린다. 남겨 두면 그만큼 계속 늦는다
      if (inputs.size > CATCH_UP) inputs.take(inputs.size - CATCH_UP);
    }
  }
}

export type Zone = new () => ZoneRoom;

/** 토큰을 확인하고 저장소에 이어진 방. 토큰은 방이 만들어지기 전에 확인한다 */
export function staffed(Base: Zone, desk: Desk): Zone {
  return class extends Base {
    protected override readonly desk = desk;

    static async onAuth(token: unknown): Promise<Passport> {
      const arrival = await desk.arrive(typeof token === 'string' ? token : '');
      if (!arrival.ok) throw new ServerError(ErrorCode.AUTH_FAILED, arrival.reason);
      const { character, blocked } = arrival;
      return { character, blocked };
    }
  };
}
