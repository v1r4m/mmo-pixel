import type { ZoneId } from '@caravan/content';
import { LANDS } from '@caravan/content';
import type { Body, Mover, Player, Seen, Steer, ZoneState } from '@caravan/shared';
import { advance, bodyOf, commandOf, copyBody, GAITS, MoveInput, moverOf, standing } from '@caravan/shared';
import type { Room } from '@colyseus/sdk';
import { Client, Predict } from '@colyseus/sdk';

/** 남을 이만큼 과거로 그린다, ms. 전송 두 번 치라 한 번쯤 늦어도 끊기지 않는다 */
const BEHIND = 100;
/** 어긋난 자리를 좁히는 빠르기, ms. 100ms면 95%가 없어진다 */
const SMOOTH = 33;
/** 한 번에 이보다 멀리 어긋나면 미끄러뜨리지 않고 바로 옮긴다, m */
const TELEPORT = 1;
/** 남의 자리가 한 번에 이만큼 뛰면 순간이동이다. 끊겼다 이어진 걸음과 헷갈리지 않게 더 넉넉하다, m */
const FAR = 3;

export interface Entrance {
  readonly url: string;
  readonly token: string;
  readonly zone: ZoneId;
}

export interface ZoneLink {
  readonly room: Room<unknown, ZoneState>;
  /** 화면을 그릴 때마다 부른다. 때가 된 입력을 보내고 내 자리를 셈한다. 서버의 첫 상태가 오기 전에는 null */
  frame(now: number, steer: Steer): Mover | null;
  /** 지금 화면에 보일 남들. 서버는 가까운 사람만 보낸다 */
  others(): Iterable<readonly [id: string, seen: Seen]>;
  /** 서버의 답으로 내 자리가 고쳐질 때마다 부른다. 맞았으면 0, m */
  onCorrect(listener: (metres: number) => void): void;
  /** 끊기면 false. 다시 잇는 일은 아직 하지 않는다(ROADMAP M2-7) */
  readonly alive: boolean;
  leave(): Promise<void>;
}

/**
 * 지역에 들어간다. 예측, 보정, 보간은 SDK의 `Predict`가 하고 여기서는 우리 규칙을 끼운다.
 * (고른 까닭은 docs/design/03-architecture.md §4)
 */
export async function enterZone({ url, token, zone }: Entrance): Promise<ZoneLink> {
  const land = LANDS[zone];
  if (!land) throw new Error(`아직 걸을 수 없는 지역: ${zone}`);
  const client = new Client(url);
  client.auth.token = token;
  const room = await client.joinOrCreate<ZoneState>(zone);
  room.reconnection.enabled = false;
  let alive = true;
  room.onLeave(() => {
    alive = false;
  });
  const predict = Predict.get(room, { mode: 'lerp', delay: BEHIND });
  predict.attachAll('players', { mode: 'lerp', fields: ['x', 'y', 'z', 'within'], snap: FAR });
  const input = room.input({ type: MoveInput, mode: 'reliable' });

  let listener: (metres: number) => void = () => {};
  const follow = (player: Player) => {
    const body: Body = bodyOf(standing(0, 0, 0));
    copyBody(body, player);
    const before = { x: 0, z: 0 };
    const sim = predict.sim({
      input,
      // 감싸 두면 SDK가 모든 숫자를 화면 값으로 다루지 않는다. 방향이 바뀐 것이 순간이동으로 읽히지 않게 한다
      world: { body },
      step: ({ dt }, world, command) => advance(world.body, command, dt, land.place),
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
  /** 지난 틱 뒤에 눌린 것. 틱보다 짧게 누른 키도 한 틱은 듣는다 */
  let tapped: Steer | undefined;

  return {
    room,
    frame(now, steer) {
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
        yield [id, { ...shown, heading: player.heading, gait: GAITS[player.gait] ?? 'idle' }];
      }
    },
    get alive() {
      return alive;
    },
    onCorrect(next) {
      listener = next;
    },
    async leave() {
      await room.leave();
    },
  };
}
