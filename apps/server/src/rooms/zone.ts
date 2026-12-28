import type { Land } from '@caravan/content';
import type { ChatReply, Command, Said } from '@caravan/shared';
import {
  advance,
  bodyOf,
  CHANNEL_SIZE,
  CHAT,
  copyBody,
  lookCode,
  MoveInput,
  OWNER,
  Player,
  standing,
  TICK_RATE,
  ZoneState,
} from '@caravan/shared';
import type { Client } from '@colyseus/core';
import { ErrorCode, Room, ServerError } from '@colyseus/core';
import { StateView } from '@colyseus/schema';
import { z } from 'zod';
import type { Arrival, Character } from '../services/characters.ts';
import { Pace, tidy } from '../systems/chat.ts';
import { Sight } from '../systems/sight.ts';
import { openSpot } from '../systems/spot.ts';

/** 늦게 몰려온 입력을 한 번에 따라잡는 한도, 틱. 이보다 오래 끊기면 그동안의 걸음은 없던 일이 된다 */
const CATCH_UP = 10;
/** 틱마다 쌓이는 몫. 1보다 조금 커야 시계가 빠른 컴퓨터의 입력이 쌓여 늦어지지 않는다 */
const REFILL = 1.02;

/** 다듬기 전의 글. 풀어 쓴 한글과 섞인 군더더기를 봐줄 만큼만 길다 */
const ChatMessage = z.object({ text: z.string().max(CHAT.length * 4) });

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
  /** 접속마다 지금 처리해도 되는 입력의 수 */
  readonly #credit = new Map<string, number>();
  readonly #sights = new Map<string, Sight<Player>>();
  readonly #paces = new Map<string, Pace>();

  override messages = {
    chat: (client: Client, message: unknown): ChatReply => this.#hear(client, message),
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

  override onJoin(client: Client, _options: unknown, { name, look }: Character): void {
    if (!this.#land) throw new Error('지역이 정해지지 않은 방이다');
    const { place, start } = this.#land;
    const { x, z } = openSpot(place.street, start, this.state.players.values());
    const player = new Player();
    copyBody(player, bodyOf(standing(x, z, start.heading)));
    player.name = name;
    player.look = lookCode(look);
    this.state.players.set(client.sessionId, player);
    this.#credit.set(client.sessionId, CATCH_UP);
    this.#sights.set(client.sessionId, new Sight());
    this.#paces.set(client.sessionId, new Pace(CHAT.burst, CHAT.window));
    client.view = new StateView();
    client.view.add(player, OWNER);
  }

  override onLeave(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.#sights.delete(client.sessionId);
    this.#paces.delete(client.sessionId);
    if (player) for (const sight of this.#sights.values()) sight.forget(player);
    client.view?.dispose();
    this.#credit.delete(client.sessionId);
  }

  /** 한 사람의 말을 그 사람이 보이고 벽으로 막히지 않은 사람들에게 전한다. 말한 사람도 다듬은 글을 받는다 */
  #hear({ sessionId }: Client, message: unknown): ChatReply {
    const speaker = this.state.players.get(sessionId);
    const parsed = ChatMessage.safeParse(message);
    const text = parsed.success ? tidy(parsed.data.text) : undefined;
    if (!speaker || !text) return { ok: false, reason: 'bad' };
    if (!this.#paces.get(sessionId)?.take(performance.now())) return { ok: false, reason: 'fast' };
    const said: Said = { from: sessionId, text };
    for (const listener of this.clients) {
      const ears = this.state.players.get(listener.sessionId);
      const near = ears === speaker || this.#sights.get(listener.sessionId)?.seen.has(speaker);
      if (ears && near && indoors(ears) === indoors(speaker)) listener.send('chat', said);
    }
    return { ok: true };
  }

  /** 저마다 가까운 사람만 받게 한다 */
  #look(): void {
    const { players } = this.state;
    for (const { sessionId, view } of this.clients) {
      const me = players.get(sessionId);
      if (!me || !view) continue;
      this.#sights.get(sessionId)?.look(
        me,
        players.values(),
        (who) => view.add(who),
        (who) => view.remove(who),
      );
    }
  }

  #tick(dt: number, { place }: Land): void {
    for (const [id, player] of this.state.players) {
      const inputs = this.inputs.get(id);
      let credit = Math.min(CATCH_UP, (this.#credit.get(id) ?? 0) + REFILL);
      for (; credit >= 1; credit--) {
        const command: Command | undefined = inputs.next();
        if (!command) break;
        advance(player, command, dt, place);
      }
      this.#credit.set(id, credit);
      // 따라잡을 수 없는 만큼은 버린다. 남겨 두면 그만큼 계속 늦는다
      if (inputs.size > CATCH_UP) inputs.take(inputs.size - CATCH_UP);
    }
  }
}

export type Zone = new () => ZoneRoom;

/** 토큰을 확인하고 들이는 방. 방이 만들어지기 전에 확인한다 */
export function guarded(Base: Zone, enter: (token: string) => Promise<Arrival>): Zone {
  return class extends Base {
    static async onAuth(token: unknown): Promise<Character> {
      const arrival = await enter(typeof token === 'string' ? token : '');
      if (!arrival.ok) throw new ServerError(ErrorCode.AUTH_FAILED, arrival.reason);
      return arrival.character;
    }
  };
}
