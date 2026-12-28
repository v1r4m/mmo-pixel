import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { Mover, Steer } from '@caravan/shared';
import { TAKEN } from '@caravan/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Session } from '../src/net/session.ts';
import type { ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';
import { BagModel } from '../src/ui/bagModel.ts';
import { badWire } from './wire.ts';

const SERVER = join(import.meta.dirname, '../../server');
const STILL: Steer = { x: 0, z: 0, slow: false };
const RIGHT: Steer = { x: 1, z: 0, slow: false };
/** 시험 서버는 1초마다 저장하고, 끊긴 자리를 3초 맡아 둔다 */
const SAVED = 1600;
/** 여러 번 기다리는 시험들이라 컴퓨터가 바쁘면 기본 5초로는 모자란다, ms */
const PATIENCE = 20_000;

interface Running {
  readonly process: ChildProcess;
  readonly port: number;
  readonly database: string;
}

/** 강제로 끄는 신호가 서버에 바로 닿도록 중간에 아무것도 끼우지 않고 띄운다 */
async function launch(env: NodeJS.ProcessEnv = {}): Promise<Running> {
  const child = spawn(process.execPath, ['test/zone-server.ts'], {
    cwd: SERVER,
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  return new Promise((done, fail) => {
    let said = '';
    child.stdout?.on('data', (text: Buffer) => {
      said += text;
      const found = /PORT (\d+)\nDB (\S+)\n/.exec(said);
      if (found) done({ process: child, port: Number(found[1]), database: found[2] ?? '' });
    });
    child.on('exit', (code) => fail(new Error(`시험 서버가 꺼졌다: ${code}`)));
  });
}

async function stop({ process: child }: Running): Promise<void> {
  const gone = new Promise((done) => child.on('exit', done));
  child.stdin?.end();
  expect(await gone).toBe(0);
}

let server: Running;
beforeAll(async () => {
  server = await launch();
}, 20_000);
afterAll(() => stop(server));

const home = (port: number): string => `http://127.0.0.1:${port}`;
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function guest(url: string): Promise<(via?: string) => Promise<ZoneLink>> {
  const { token } = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as {
    token: string;
  };
  return (via = url) => enterZone({ url: via, token, zone: 'neon-shallows' });
}

/** ms 동안 화면처럼 돌리고 마지막 자리를 돌려준다 */
async function play(link: ZoneLink, ms: number, steer = STILL): Promise<Mover> {
  const end = performance.now() + ms;
  let at: Mover | null = null;
  while (performance.now() < end || !at) {
    if (performance.now() > end + 5000) throw new Error('서버의 첫 상태가 오지 않았다');
    at = link.frame(performance.now(), steer);
    await wait(16);
  }
  return at;
}

async function until(what: string, ok: () => boolean, ms = 10_000): Promise<void> {
  const end = performance.now() + ms;
  while (!ok()) {
    if (performance.now() > end) throw new Error(`기다려도 되지 않았다: ${what}`);
    await wait(20);
  }
}

const apart = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.hypot(a.x - b.x, a.z - b.z);
const seen = (link: ZoneLink): string[] => [...link.others()].map(([id]) => id);

test.concurrent(
  '같은 사람이 또 들어오면 앞의 접속이 끊기고, 뒤의 접속이 그 자리를 잇는다',
  async () => {
    const [enter, enterWitness] = [await guest(home(server.port)), await guest(home(server.port))];
    const [first, witness] = [await enter(), await enterWitness()];
    await play(first, 800, RIGHT);
    const at = await play(first, 400);
    await play(witness, 200);
    expect(seen(witness)).toContain(first.room.sessionId);
    const second = await enter();
    expect(await first.gone).toBe(TAKEN);
    expect(first.alive).toBe(false);
    expect(apart(await play(second, 300), at)).toBeLessThan(0.05);
    await play(witness, 300);
    // 허깨비도, 빈자리도 없다. 함께 도는 시험의 사람들도 드나들어 수는 세지 않는다
    expect(seen(witness)).toContain(second.room.sessionId);
    expect(seen(witness)).not.toContain(first.room.sessionId);
    // 한꺼번에 들어와도 하나만 남는다
    const rush = await Promise.allSettled([enter(), enter(), enter()]);
    await wait(300);
    const alive = rush.filter((one) => one.status === 'fulfilled' && one.value.alive);
    expect(alive).toHaveLength(1);
    await Promise.all([
      witness.leave(),
      ...rush.map((one) => one.status === 'fulfilled' && one.value.leave()),
    ]);
  },
  PATIENCE,
);

test.concurrent(
  '끊겼다 이으면 있던 자리이고, 밀려난 창은 다시 잇지 않는다',
  async () => {
    const url = home(server.port);
    const enter = await guest(url);
    const wire = await badWire(server.port, { delay: 5, loss: 0, seed: 1 });
    let down = false;
    const session = new Session(
      await enter(wire.url),
      () => (down ? Promise.reject(new Error('끊겼다')) : enter()),
      () => {},
    );
    const first = session.link;
    await play(first, 700, RIGHT);
    const at = await play(first, 400);
    down = true;
    await wire.close();
    await until('끊긴 것을 안다', () => session.standing === 'lost');
    await wait(1200);
    down = false;
    await until('다시 잇는다', () => session.standing === 'on');
    expect(session.link).not.toBe(first);
    expect(apart(await play(session.link, 300), at)).toBeLessThan(0.05);

    const elsewhere = await enter();
    await until('밀려난 것을 안다', () => session.standing === 'taken');
    await wait(1000);
    expect(session.standing).toBe('taken');
    expect(elsewhere.alive).toBe(true);
    await elsewhere.leave();
  },
  PATIENCE,
);

test.concurrent(
  '옮겨 달라 하고 답을 듣기 전에 끊겨도, 다시 이은 뒤 한 번만 옮겨진다',
  async () => {
    const enter = await guest(home(server.port));
    const wire = await badWire(server.port, { delay: 100, loss: 0, seed: 2 });
    /** 가방이 보낸 부탁과 들은 답 */
    const asked: [opId: string, reply: unknown][] = [];
    const session = new Session(
      await enter(wire.url),
      () => enter(),
      (link) => {
        const { stow } = link;
        Object.assign(link, {
          stow: async (move: Parameters<typeof stow>[0]) => {
            const reply = await stow(move).catch(() => 'lost');
            asked.push([move.opId, reply]);
            if (reply === 'lost') throw new Error('lost');
            return reply;
          },
        });
      },
    );
    const first = session.link;
    await first.room.request('grant', ['lamp', 5]);
    first.room.send('indoors');
    const model = new BagModel(() => session.link);
    model.toggle(true);
    await until('가방이 보인다', () => model.known.value);
    model.move('lamp', 'storage', false);
    // 부탁은 100ms 뒤에 닿고 답은 200ms 뒤에 온다. 그 사이에 끊는다
    await wait(150);
    await wire.close();
    await until('다시 부탁해 답을 듣는다', () => asked.some(([, reply]) => reply !== 'lost'));
    const [opId] = asked[0] ?? [];
    expect(asked[0]).toEqual([opId, 'lost']);
    expect(session.link).not.toBe(first);
    // 처음 부탁이 이미 옮겼으므로 두 번 옮겨졌다면 둘이 된다
    const moved = { bag: [{ item: 'lamp', qty: 4 }], storage: [{ item: 'lamp', qty: 1 }] };
    expect(asked.at(-1)).toEqual([opId, { ok: true, ...moved }]);
    expect(asked.every(([id]) => id === opId)).toBe(true);
    await wait(50);
    expect(model.held.value).toEqual(moved);
    expect(await session.link.items()).toEqual({ ok: true, ...moved });
    await session.link.leave();
  },
  PATIENCE,
);

test.concurrent(
  '돌아오지 않으면 자리를 비우고, 나중에 와도 있던 곳이다',
  async () => {
    const url = home(server.port);
    const [enter, enterWitness] = [await guest(url), await guest(url)];
    const witness = await enterWitness();
    const link = await enter();
    const { sessionId } = link.room;
    // 있던 곳에 누가 서 있으면 비켜 서게 된다. 함께 도는 시험의 사람들과 반대쪽으로 간다
    await play(link, 1200, { x: -1, z: 0, slow: false });
    const at = await play(link, 400);
    const there = (): boolean => {
      witness.frame(performance.now(), STILL);
      return [...witness.others()].some(([id]) => id === sessionId);
    };
    await until('서로 보인다', there);
    link.cut();
    await wait(1500);
    expect(there()).toBe(true);
    await until('떠난다', () => !there(), 4000);
    const back = await enter();
    expect(apart(await play(back, 300), at)).toBeLessThan(0.05);
    await Promise.all([back.leave(), witness.leave()]);
  },
  PATIENCE,
);

test.concurrent('서버가 강제로 꺼졌다 켜져도 저장한 자리에서 잇는다', async () => {
  const first = await launch();
  const url = home(first.port);
  const enters = await Promise.all([guest(url), guest(url), guest(url)]);
  const sessions = await Promise.all(
    enters.map(
      async (enter) =>
        new Session(
          await enter(),
          () => enter(),
          () => {},
        ),
    ),
  );
  const old = sessions.map(({ link }) => link);
  await Promise.all(old.map((link, i) => play(link, 500 + i * 400, RIGHT)));
  const at = await Promise.all(old.map((link) => play(link, SAVED)));

  first.process.kill('SIGKILL');
  await until('모두 끊긴 것을 안다', () => sessions.every(({ standing }) => standing === 'lost'));
  const second = await launch({ ZONE_DB: first.database, ZONE_PORT: `${first.port}` });
  await until('모두 다시 잇는다', () => sessions.every(({ standing }) => standing === 'on'), 15_000);
  const back = await Promise.all(sessions.map(({ link }) => play(link, 300)));
  // 셋이 겹치지 않게 조금 비켜 설 수는 있다
  back.forEach((here, i) => {
    expect(apart(here, at[i] as Mover)).toBeLessThan(1);
  });
  // 남은 권한이 저장을 막지 않는다
  const moved = await play(sessions[0]?.link as ZoneLink, 600, { x: -1, z: 0, slow: false });
  const stay = await play(sessions[0]?.link as ZoneLink, 300);
  await sessions[0]?.link.leave();
  expect(apart(moved, stay)).toBeLessThan(1);
  const again = await (enters[0] as () => Promise<ZoneLink>)();
  expect(apart(await play(again, 300), stay)).toBeLessThan(1);
  await Promise.all([again, ...sessions.slice(1).map(({ link }) => link)].map((link) => link.leave()));
  await stop(second);
}, 40_000);
