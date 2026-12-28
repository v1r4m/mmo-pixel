import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { SeatTicket } from '@caravan/shared';
import { TAKEN } from '@caravan/shared';
import { Client } from '@colyseus/sdk';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Session } from '../src/net/session.ts';
import type { ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';
import { PartyModel } from '../src/ui/partyModel.ts';

const SERVER = join(import.meta.dirname, '../../server');
const STILL = { x: 0, z: 0, slow: false };
/** 다섯이면 꽉 차고, 그 가운데 둘은 일행의 몫이다 */
const [SIZE, SPARE] = [5, 2];

let server: ChildProcess;
let url = '';
beforeAll(async () => {
  server = spawn(process.execPath, ['test/zone-server.ts'], {
    cwd: SERVER,
    env: { ...process.env, ZONE_SIZE: `${SIZE}`, ZONE_SPARE: `${SPARE}`, ZONE_TIDY: '10000' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  url = await new Promise((done, fail) => {
    server.stdout?.on('data', (text: Buffer) => {
      const found = /PORT (\d+)/.exec(text.toString());
      if (found) done(`http://127.0.0.1:${found[1]}`);
    });
    server.on('exit', (code) => fail(new Error(`시험 서버가 꺼졌다: ${code}`)));
  });
}, 20_000);
afterAll(async () => {
  const gone = new Promise((done) => server.on('exit', done));
  server.stdin?.end();
  expect(await gone).toBe(0);
});

type Enter = (seat?: SeatTicket) => Promise<ZoneLink>;
async function account(): Promise<Enter> {
  const { token } = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as {
    token: string;
  };
  return (seat) => enterZone({ url, token, zone: 'neon-shallows', seat });
}
const sessions: Session[] = [];
async function come(enter: Enter): Promise<Session> {
  const session = new Session(await enter(), enter, () => {});
  sessions.push(session);
  return session;
}
async function play(ms: number): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    for (const { link } of sessions) if (link.alive) link.frame(performance.now(), STILL);
    await new Promise((done) => setTimeout(done, 16));
  }
}
const room = ({ link }: Session): string => link.room.roomId;
const id = ({ link }: Session): string => link.room.sessionId;
const nameOf = ({ link }: Session): string => new Map(link.campers).get(link.own)?.owner ?? '';
const sees = (one: Session, who: Session): boolean => [...one.link.others()].some(([key]) => key === id(who));
const lamps = async ({ link }: Session): Promise<number> => {
  const reply = await link.items();
  return (reply.ok && reply.bag.find(({ item }) => item === 'lamp')?.qty) || 0;
};
async function until<T>(what: () => T): Promise<T> {
  for (let i = 0; i < 60 && !what(); i++) await play(50);
  return what();
}
async function befriend(host: ZoneLink, guest: ZoneLink): Promise<void> {
  expect(await host.invite(guest.room.sessionId)).toEqual({ ok: true });
  expect(await guest.answer(host.room.sessionId, true)).toEqual({ ok: true });
  await play(100);
}

test('꽉 찬 채널에 일행은 들어가고 남은 다른 채널로 간다. 옮긴 뒤 두 채널에 함께 있지 않는다', async () => {
  const host = await come(await account());
  const [name, home] = [await until(() => nameOf(host)), room(host)];
  // 같은 채널에서 셋과 일행이 되고, 셋은 나간다
  const enters = await Promise.all([account(), account(), account()]);
  for (const enter of enters) {
    // `Session`은 끊기면 스스로 돌아오므로 쓰지 않는다
    const mate = await enter();
    expect(mate.room.roomId).toBe(home);
    await play(200);
    await befriend(host.link, mate);
    expect(await mate.follow(name)).toEqual({ ok: false, reason: 'bad' });
    await mate.room.request('grant', ['lamp', 3]);
    await mate.leave();
    // 서버가 떠난 것을 알 때까지
    await play(200);
  }

  // 남들이 빈 곳을 채우면 셋에서 닫힌다. 방에는 아직 두 자리가 남았다
  const strangers = [await come(await account()), await come(await account())];
  expect(strangers.map(room)).toEqual([home, home]);
  const friends: Session[] = [];
  for (const enter of enters) friends.push(await come(enter));
  const [away, second, third] = friends as [Session, Session, Session];
  const elsewhere = room(away);
  expect(elsewhere).not.toBe(home);
  expect(friends.map(room)).toEqual([elsewhere, elsewhere, elsewhere]);
  await play(300);
  expect(away.link.party?.find((mate) => mate.name === name)).toMatchObject({ where: 'away', id: '' });
  expect(sees(second, away)).toBe(true);
  // 다른 채널에도 일행의 말이 닿는다
  const heard: string[] = [];
  away.link.onPartySaid(({ text }) => heard.push(text));
  await host.link.sayToParty('여기로 와요');
  await play(100);
  expect(heard).toEqual(['여기로 와요']);

  // 두 번 눌러도 한 번만 옮긴다
  const [old, whose] = [away.link, nameOf(away)];
  const panel = new PartyModel(
    () => away.link,
    (who) => away.follow(who),
  );
  const watching = setInterval(() => {
    const { alive, party } = away.link;
    if (alive && party) panel.update(party, 0);
  }, 1);
  const [moved, twice] = await Promise.all([away.follow(name), away.follow(name)]);
  expect([moved, twice]).toEqual([{ ok: true }, { ok: false, reason: 'bad' }]);
  expect(await old.gone).toBe(TAKEN);
  await play(400);
  clearInterval(watching);
  // 옮기는 사이에 일행이 흩어졌다고 잘못 알리지 않는다
  expect(panel.rows.value.map(({ text }) => text)).toEqual(
    [host, second, third].map((mate) => `${nameOf(mate)}님과 함께 다녀요`),
  );
  expect([away.standing, room(away)]).toEqual(['on', home]);
  expect([sees(host, away), sees(second, away)]).toEqual([true, false]);
  // 차도 따라왔고, 일행 곁에 섰고, 가진 것은 그대로다
  const vans = ({ link }: Session) => [...link.campers].filter(([, { owner }]) => owner === whose).length;
  expect([vans(host), vans(second)]).toEqual([1, 0]);
  const mate = [...away.link.others()].find(([key]) => key === id(host))?.[1];
  const me = away.link.frame(performance.now(), STILL);
  expect(Math.hypot((mate?.x ?? 99) - (me?.x ?? 0), (mate?.z ?? 99) - (me?.z ?? 0))).toBeLessThan(2);
  expect(await lamps(away)).toBe(3);

  // 일행의 몫에 앉은 사람이 새로 고쳐도 그 채널이고, 남은 여전히 다른 채널로 간다
  expect(room(await come(enters[0] as Enter))).toBe(home);
  const last = room(await come(await account()));
  expect(last).not.toBe(home);
  expect(last).toBe(elsewhere);

  // 다섯이 다 차면 일행도 가지 못하고 있던 채널에 남는다. 자리가 나면 간다
  expect(await second.follow(name)).toEqual({ ok: true });
  expect(await third.follow(name)).toEqual({ ok: false, reason: 'full' });
  expect([third.standing, third.link.alive, room(third)]).toEqual(['on', true, elsewhere]);
  await strangers[0]?.link.leave();
  await play(200);
  expect(await third.follow(name)).toEqual({ ok: true });
  expect(room(third)).toBe(home);
}, 30_000);

test('채널은 서버가 고른다. 방을 새로 만들거나 번호로 들어올 수 없다', async () => {
  const { roomId } = (sessions[0] as Session).link.room;
  const { token } = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as {
    token: string;
  };
  const client = new Client(url);
  client.auth.token = token;
  await expect(client.create('neon-shallows')).rejects.toThrow('invalid method');
  await expect(client.joinById(roomId)).rejects.toThrow('invalid method');
});
