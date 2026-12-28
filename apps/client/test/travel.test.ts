import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { CAMP_LAND, ROAD } from '@caravan/content';
import type { Departing, SeatTicket, Steer, ZoneState } from '@caravan/shared';
import { ROAD_ROOM } from '@caravan/shared';
import { Client } from '@colyseus/sdk';
import { expect, test } from 'vitest';
import { Session } from '../src/net/session.ts';
import type { ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';

const SERVER = join(import.meta.dirname, '../../server');
const STILL: Steer = { x: 0, z: 0, slow: false };
const [HERE, THERE] = ['neon-shallows', 'salt-highway'] as const;
const PATIENCE = 40_000;

interface Running {
  readonly process: ChildProcess;
  readonly port: string;
  readonly database: string;
  /** 정한 단계에 멈췄다 */
  readonly halted: Promise<void>;
}
async function launch(env: NodeJS.ProcessEnv): Promise<Running> {
  const child = spawn(process.execPath, ['test/zone-server.ts'], {
    cwd: SERVER,
    env: { ...process.env, ZONE_LAND: 'camp', ZONE_TIDY: '60000', ...env },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let halt = (): void => {};
  const halted = new Promise<void>((done) => {
    halt = done;
  });
  return new Promise((done, fail) => {
    let said = '';
    child.stdout?.on('data', (text: Buffer) => {
      said += text;
      if (said.includes('HALT')) halt();
      const found = /PORT (\d+)\nDB (\S+)\n/.exec(said);
      if (found) done({ process: child, port: found[1] ?? '', database: found[2] ?? '', halted });
    });
    child.on('exit', (code) => fail(new Error(`시험 서버가 꺼졌다: ${code}`)));
  });
}
async function stop({ process: child }: Running): Promise<void> {
  const gone = new Promise((done) => child.on('exit', done));
  child.stdin?.end();
  expect(await gone).toBe(0);
}

type Enter = (seat?: SeatTicket) => Promise<ZoneLink>;
/** 한 서버에 들어온 사람들. 여러 서버의 시험이 함께 돈다 */
class Crowd {
  readonly url: string;
  readonly sessions: Session[] = [];
  /** 모두 나갔다. `Session`이 스스로 돌아오지 않게 한다 */
  left = false;
  readonly steers = new Map<Session, Steer>();
  constructor({ port }: Running) {
    this.url = `http://127.0.0.1:${port}`;
  }
  async account(): Promise<Enter> {
    const made = await (await fetch(`${this.url}/auth/guest`, { method: 'POST' })).json();
    const { token } = made as { token: string };
    return (seat) => enterZone({ url: this.url, token, zone: HERE, seat, land: CAMP_LAND });
  }
  async come(enter: Enter): Promise<Session> {
    const session = new Session(
      await enter(),
      (seat) => (this.left ? Promise.reject(new Error('banned')) : enter(seat)),
      () => {},
    );
    this.sessions.push(session);
    await session.link.look;
    return session;
  }
  async play(ms: number): Promise<void> {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      for (const session of this.sessions) {
        const { link } = session;
        if (link.alive) link.frame(performance.now(), this.steers.get(session) ?? STILL);
      }
      await new Promise((done) => setTimeout(done, 16));
    }
  }
  async until(what: string, there: () => boolean, ms = 8000): Promise<void> {
    const end = performance.now() + ms;
    while (!there()) {
      if (performance.now() > end) throw new Error(`기다려도 되지 않았다: ${what}`);
      await this.play(50);
    }
  }
}
const me = ({ link }: Session) => link.room.state.players.get(link.room.sessionId);
const nameOf = (one: Session): string => me(one)?.name ?? '';
const vansOf = ({ link }: Session): string[] => Array.from(link.campers, ([, { owner }]) => owner).sort();
const xOfVan = (one: Session): number => {
  const spot = one.link.room.state.campers.get(me(one)?.home ?? '')?.spot ?? -1;
  return one.link.zone === ROAD_ROOM ? (ROAD.camps[0] ?? 0) : (CAMP_LAND.camps[spot] ?? CAMP_LAND.lot);
};
const count = async ({ link }: Session): Promise<Record<'bag' | 'storage', number>> => {
  const held = await link.items();
  if (!held.ok) throw new Error('가방을 열지 못했다');
  const lamps = (of: typeof held.bag): number => of.find(({ item }) => item === 'lamp')?.qty ?? 0;
  return { bag: lamps(held.bag), storage: lamps(held.storage) };
};
interface Books {
  wrong: unknown[];
  people: { name: string; zone: string; status: string; room: string | null }[];
  vans: { zone: string; status: string }[];
  rooms: { name: string; roomId: string; clients: number }[];
}
const books = ({ link }: Session): Promise<Books> => link.room.request('audit');

/** 주인과 손님이 주인의 차에 탔다. 주인은 등 다섯을 가졌다 */
async function boarded(crowd: Crowd): Promise<{ enters: [Enter, Enter]; host: Session; guest: Session }> {
  const enters: [Enter, Enter] = [await crowd.account(), await crowd.account()];
  const [host, guest] = [await crowd.come(enters[0]), await crowd.come(enters[1])];
  await host.link.allow('anyone');
  await host.link.room.request('grant', ['lamp', 5]);
  host.link.room.send('indoors');
  guest.link.room.send('indoors', host.link.own);
  await crowd.until('차에 탄다', () => [host, guest].every((one) => me(one)?.home === host.link.own));
  return { enters, host, guest };
}

test.concurrent(
  '함께 탄 차로 떠나 길을 달리다가 건너뛰면 새 지역에서 그 차 안에 있다',
  async () => {
    const server = await launch({});
    const crowd = new Crowd(server);
    const { enters, host, guest } = await boarded(crowd);
    const [hostName, guestName] = [nameOf(host), nameOf(guest)];
    const watcher = await crowd.come(await crowd.account());
    await crowd.play(200);
    expect(vansOf(watcher)).toEqual([hostName, guestName, nameOf(watcher)].sort());

    // 손님은 떠나게 할 수 없고, 주인은 그만둘 수 있다
    const heard: (Departing | undefined)[] = [];
    guest.link.onDeparting((departing) => heard.push(departing));
    expect(await guest.link.travel(THERE)).toMatchObject({ ok: false });
    expect(await host.link.travel('greenhouse-dome')).toMatchObject({ ok: false });
    expect(await host.link.travel(THERE)).toEqual({ ok: true });
    expect(await host.link.stay()).toEqual({ ok: true });
    await crowd.play(200);
    expect(heard).toEqual([{ to: THERE, driver: hostName, left: 10_000 }, undefined]);
    expect([host, guest].map(({ link }) => link.zone)).toEqual([HERE, HERE]);

    // 손님은 부엌 쪽으로 걸어가 있는다
    crowd.steers.set(guest, { x: -1, z: 0, slow: false });
    await crowd.play(500);
    crowd.steers.clear();
    await crowd.play(300);
    const seat = (one: Session): number => (me(one)?.x ?? Number.NaN) - xOfVan(one);
    const [hostAt, guestAt] = [seat(host), seat(guest)];
    expect(await host.link.travel(THERE)).toEqual({ ok: true });
    expect(await guest.link.ready()).toEqual({ ok: true });
    await crowd.until('길에 오른다', () => [host, guest].every(({ link }) => link.zone === ROAD_ROOM));
    await crowd.until('서로 보인다', () => [...guest.link.others()].length === 1);
    expect(seat(host)).toBeCloseTo(hostAt, 2);
    expect(seat(guest)).toBeCloseTo(guestAt, 2);
    expect(vansOf(guest)).toEqual([hostName]);
    expect(guest.link.trip?.to).toBe(THERE);
    await crowd.play(300);
    expect(vansOf(watcher)).toEqual([nameOf(watcher)]);
    expect((await books(watcher)).people.filter(({ status }) => status === 'traveling')).toHaveLength(2);

    // 달리는 동안: 문은 열리지 않고, 걷고, 말하고, 물건을 옮긴다
    const said: string[] = [];
    guest.link.onSaid(({ text }) => said.push(text));
    await host.link.say('창밖 좀 봐요');
    const { doorway } = { doorway: [...host.link.doors()][0] };
    guest.link.room.send('indoors', host.link.own);
    await crowd.play(200);
    let worst = 0;
    guest.link.onCorrect((metres) => {
      worst = Math.max(worst, metres);
    });
    crowd.steers.set(guest, { x: 0, z: 1, slow: false });
    await crowd.play(900);
    crowd.steers.clear();
    expect(doorway?.owner).toBe(hostName);
    expect(me(guest)).toMatchObject({ within: 1, home: host.link.own });
    expect(worst).toBeLessThan(0.01);
    expect(said).toEqual(['창밖 좀 봐요']);
    const opId = randomUUID();
    expect(await host.link.stow({ opId, item: 'lamp', qty: 2, to: 'storage' })).toMatchObject({ ok: true });

    // 새로 고쳐도 달리던 차다. 옛 자리를 물려받는다
    const again = await crowd.come(enters[1]);
    await crowd.play(200);
    expect(again.link.zone).toBe(ROAD_ROOM);
    expect(again.link.room.roomId).toBe(host.link.room.roomId);
    expect([...host.link.others()]).toHaveLength(1);

    // 건너뛰기는 주인만
    expect(await again.link.skip()).toMatchObject({ ok: false });
    const before = seat(host);
    expect(await host.link.skip()).toEqual({ ok: true });
    await crowd.until('닿는다', () => [host, again].every(({ link }) => link.zone === THERE));
    await crowd.play(400);
    expect(again.link.room.roomId).toBe(host.link.room.roomId);
    expect(seat(host)).toBeCloseTo(before, 2);
    expect([host, again].map((one) => me(one)?.home)).toEqual([host.link.own, host.link.own]);
    expect(vansOf(again)).toEqual([hostName, guestName].sort());
    expect(await count(host)).toEqual({ bag: 3, storage: 2 });
    // 같은 번호로 다시 부탁해도 한 번이다
    expect(await host.link.stow({ opId, item: 'lamp', qty: 2, to: 'storage' })).toMatchObject({ ok: true });
    expect(await count(host)).toEqual({ bag: 3, storage: 2 });
    const { wrong, people, vans } = await books(host);
    expect(wrong).toEqual([]);
    expect(people.filter(({ zone, status }) => zone === THERE && status === 'settled')).toHaveLength(2);
    expect(vans.every(({ status }) => status === 'settled')).toBe(true);
    // 옛 지역으로 들어가려 해도 지금 있는 지역이다
    expect((await crowd.come(enters[0])).link.zone).toBe(THERE);
    await stop(server);
  },
  PATIENCE,
);

test.concurrent(
  '대답이 없어도 떠나고, 때가 되면 스스로 닿는다. 모두 끊기면 도착한 것이다',
  async () => {
    const server = await launch({ ZONE_TRIP: '1500', ZONE_BOARDING: '1500' });
    const crowd = new Crowd(server);
    const { enters, host, guest } = await boarded(crowd);
    expect(await host.link.travel(THERE)).toEqual({ ok: true });
    await crowd.until('기다리다 떠난다', () => guest.link.zone === ROAD_ROOM);
    await crowd.until('스스로 닿는다', () => [host, guest].every(({ link }) => link.zone === THERE));
    // 돌아가는 길에 모두 나간다
    await crowd.play(300);
    expect(await host.link.travel(HERE)).toEqual({ ok: true });
    expect(await guest.link.ready()).toEqual({ ok: true });
    await crowd.until('길에 오른다', () => [host, guest].every(({ link }) => link.zone === ROAD_ROOM));
    crowd.left = true;
    await Promise.all([host.link.leave(), guest.link.leave()]);
    // 스스로 다시 이으려던 옛 접속이 그만둘 때까지
    await crowd.until('그만둔다', () => [host, guest].every(({ standing }) => standing === 'alone'));
    crowd.sessions.length = 0;
    crowd.left = false;
    const back = await Promise.all(enters.map((enter) => crowd.come(enter)));
    await crowd.until('닿는다', () => back.every(({ link }) => link.zone === HERE));
    await crowd.play(300);
    const { wrong, people } = await books(back[0] as Session);
    expect(wrong).toEqual([]);
    expect(people.map(({ zone, status }) => [zone, status])).toEqual([
      [HERE, 'settled'],
      [HERE, 'settled'],
    ]);
    await stop(server);
  },
  PATIENCE,
);

test.concurrent(
  '기다리는 사이에 탄 사람에게도 묻고, 주인이 내리면 그만둔다',
  async () => {
    const server = await launch({});
    const crowd = new Crowd(server);
    const { host, guest } = await boarded(crowd);
    const late = await crowd.come(await crowd.account());
    const heard: (Departing | undefined)[] = [];
    late.link.onDeparting((departing) => heard.push(departing));
    expect(await host.link.travel(THERE)).toEqual({ ok: true });
    await crowd.play(500);
    expect(heard).toEqual([]);
    late.link.room.send('indoors', host.link.own);
    await crowd.until('늦게 탄 사람도 듣는다', () => heard.length === 1);
    expect(heard[0]).toMatchObject({ to: THERE, driver: nameOf(host) });
    expect(heard[0]?.left).toBeLessThan(9600);
    // 남은 한 사람이 대답하지 않았으니 떠나지 않는다
    expect(await guest.link.ready()).toEqual({ ok: true });
    await crowd.play(300);
    expect(host.link.zone).toBe(HERE);
    // 주인이 문으로 걸어 나간다
    crowd.steers.set(host, { x: 0, z: 1, slow: false });
    await crowd.until('그만둔다', () => heard.length === 2);
    crowd.steers.clear();
    expect(heard[1]).toBeUndefined();
    await crowd.play(300);
    expect([host, guest, late].map(({ link }) => link.zone)).toEqual([HERE, HERE, HERE]);
    expect(await guest.link.ready()).toMatchObject({ ok: false });
    // 다시 타서 또 떠나면, 대답하지 않던 사람이 내리는 순간 떠난다
    host.link.room.send('indoors');
    await crowd.play(200);
    expect(await host.link.travel(THERE)).toEqual({ ok: true });
    expect(await guest.link.ready()).toEqual({ ok: true });
    crowd.steers.set(late, { x: 0, z: 1, slow: false });
    await crowd.until('떠난다', () => [host, guest].every(({ link }) => link.zone === ROAD_ROOM), 5000);
    expect(late.link.zone).toBe(HERE);
    await stop(server);
  },
  PATIENCE,
);

test.concurrent(
  '길 위의 방에는 스스로 들어갈 수 없다',
  async () => {
    const server = await launch({});
    const { token } = (await (
      await fetch(`http://127.0.0.1:${server.port}/auth/guest`, { method: 'POST' })
    ).json()) as { token: string };
    const client = new Client(`http://127.0.0.1:${server.port}`);
    client.auth.token = token;
    await expect(client.joinOrCreate(ROAD_ROOM, { to: THERE })).rejects.toThrow('road');
    // 지역의 방을 새로 열며 길 위의 방인 척할 수도 없다
    const room = await client.joinOrCreate<ZoneState>(HERE, { to: THERE });
    await new Promise((done) => room.onStateChange.once(done));
    expect(room.state.players.get(room.sessionId)).toMatchObject({ home: '', own: 'c1' });
    await room.leave();
    await stop(server);
  },
  PATIENCE,
);

/** 단계마다, 거기서 서버가 꺼졌을 때 깨어나는 곳 */
const STAGES = [
  ['chosen', HERE],
  ['opened', HERE],
  ['left', THERE],
  ['riding', THERE],
  ['road', THERE],
  ['found', THERE],
  ['settling', THERE],
] as const;

test.concurrent.each(STAGES)(
  '%s 단계에서 강제로 꺼져도 모두 %s에서 깨고, 잃거나 늘지 않는다',
  async (stage, zone) => {
    const first = await launch({ ZONE_HALT: stage });
    const crowd = new Crowd(first);
    const { host, guest } = await boarded(crowd);
    const names = [nameOf(host), nameOf(guest)].sort();
    const [done, late] = [randomUUID(), randomUUID()];
    expect(await host.link.stow({ opId: done, item: 'lamp', qty: 1, to: 'storage' })).toMatchObject({
      ok: true,
    });
    const from = host.link;
    expect(await from.travel(THERE)).toEqual({ ok: true });
    // 떠나는 것과 동시에 물건도 옮긴다. 되었는지는 꺼진 뒤에 같은 번호로 확인한다
    void from.stow({ opId: late, item: 'lamp', qty: 1, to: 'storage' }).catch(() => {});
    await guest.link.ready();
    if (['road', 'found', 'settling'].includes(stage)) {
      await crowd.until('길에 오른다', () => [host, guest].every(({ link }) => link.zone === ROAD_ROOM));
      if (stage !== 'road') void host.link.skip().catch(() => {});
    }
    if (stage === 'road') await crowd.play(200);
    else
      await Promise.race([
        first.halted,
        crowd.play(8000).then(() => Promise.reject(new Error('멈추지 않았다'))),
      ]);
    // 트랜잭션이 끝난 단계라면 저장소에도 적혔다. 그대로 끈다
    first.process.kill('SIGKILL');
    await crowd.until('끊긴 것을 안다', () => [host, guest].every(({ standing }) => standing === 'lost'));

    const second = await launch({ ZONE_DB: first.database, ZONE_PORT: first.port });
    await crowd.until('다시 잇는다', () => [host, guest].every(({ standing }) => standing === 'on'), 15_000);
    await crowd.play(400);
    expect([host, guest].map(({ link }) => link.zone)).toEqual([zone, zone]);
    // 두 사람과 두 차가 한 방에 하나씩만 있다
    expect(vansOf(host)).toEqual(names);
    const { wrong, people, vans, rooms } = await books(host);
    expect(wrong).toEqual([]);
    const { roomId } = host.link.room;
    expect(people).toEqual(names.map((name) => ({ name, zone, status: 'settled', room: roomId })));
    expect(vans).toEqual([
      { zone, status: 'settled' },
      { zone, status: 'settled' },
    ]);
    expect(rooms).toEqual([{ name: zone, roomId, clients: 2 }]);
    // 답을 듣지 못한 부탁을 같은 번호로 다시 한다. 앞서 되었든 아니든 꼭 한 번이다
    host.link.room.send('indoors');
    await crowd.until('차에 있다', () => me(host)?.home === host.link.own);
    for (const opId of [late, done, late])
      expect(await host.link.stow({ opId, item: 'lamp', qty: 1, to: 'storage' })).toMatchObject({ ok: true });
    expect(await count(host)).toEqual({ bag: 3, storage: 2 });
    expect((await books(host)).wrong).toEqual([]);
    await stop(second);
  },
  PATIENCE,
);
