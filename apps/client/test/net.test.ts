import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { MARKET } from '@caravan/content';
import type { Mover, Seen, Steer } from '@caravan/shared';
import { createRng, FIRST_HOME, floorplan, free, ROLL, SPEED } from '@caravan/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { joinZone, within } from '../src/net/join.ts';
import type { Neighbor, ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';
import type { Wire } from './wire.ts';
import { badWire } from './wire.ts';

const SERVER = join(import.meta.dirname, '../../server');
const STILL: Steer = { x: 0, z: 0, fast: false };
const FRAME = 1000 / 60;

let server: ChildProcess;
let port = 0;
const wires: Wire[] = [];
const links: ZoneLink[] = [];

beforeAll(async () => {
  server = spawn(process.execPath, ['--run', 'zone-server'], {
    cwd: SERVER,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  port = await new Promise((done, fail) => {
    server.stdout?.on('data', (text: Buffer) => {
      const found = /PORT (\d+)/.exec(text.toString());
      if (found) done(Number(found[1]));
    });
    server.on('exit', (code) => fail(new Error(`시험 서버가 꺼졌다: ${code}`)));
  });
}, 20_000);

afterAll(async () => {
  await Promise.all(links.map((link) => link.leave()));
  await Promise.all(wires.map((wire) => wire.close()));
  const gone = new Promise((done) => server.on('exit', done));
  server.stdin?.end();
  expect(await gone).toBe(0);
});

async function wire(delay: number, loss: number, seed = 1): Promise<string> {
  const made = await badWire(port, { delay, loss, seed });
  wires.push(made);
  return made.url;
}

async function enter(url: string): Promise<ZoneLink> {
  const guest = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as { token: string };
  const link = await enterZone({ url, token: guest.token, zone: 'neon-shallows' });
  links.push(link);
  return link;
}

/** 화면처럼 초당 60번 돌린다 */
async function play(
  link: ZoneLink,
  seconds: number,
  steer: (at: Mover, t: number) => Steer,
  look?: (at: Mover, dt: number) => void,
): Promise<Mover> {
  const began = performance.now();
  let last = began;
  let at: Mover | null = null;
  while (performance.now() - began < seconds * 1000) {
    const now = performance.now();
    const next = link.frame(now, at ? steer(at, (now - began) / 1000) : STILL);
    if (next && at) look?.(next, (now - last) / 1000);
    at = next;
    last = now;
    await new Promise((done) => setTimeout(done, FRAME));
  }
  if (!at) throw new Error('서버의 첫 상태가 오지 않았다');
  return at;
}

/** 제멋대로 달리고 걷고 구르고 멈춘다 */
function wander(seed: number): (at: Mover, t: number) => Steer {
  const rng = createRng(seed);
  let until = 0;
  let steer = STILL;
  return (_at, t) => {
    if (t >= until) {
      until = t + 0.15 + rng() * 1.05;
      const angle = rng() * Math.PI * 2;
      const still = rng() < 0.15;
      steer = {
        x: still ? 0 : Math.cos(angle),
        z: still ? 0 : Math.sin(angle),
        fast: rng() < 0.2,
        roll: rng() < 0.4,
      };
    }
    return steer;
  };
}

/** 문이 at에 있는 집에 들어갔다 나오기를 되풀이한다 */
function commute(at: number): (at: Mover, t: number) => Steer {
  const door = { ...floorplan(FIRST_HOME, 0).door, x: at };
  let home = true;
  return ({ x, z, within }) => {
    if (home && within === 1 && z < door.inside - 0.3) home = false;
    if (!home && within === 0 && z > door.outside + 0.6) home = true;
    const aside = door.x - x;
    if (Math.abs(aside) > 0.1 && within === 0) return { x: aside, z: z < 0.9 ? 1 : 0, fast: false };
    return { x: aside, z: home ? -1 : 1, fast: false };
  };
}

const p95 = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)] ?? Number.NaN;

test.concurrent('지연과 손실이 있어도 예측이 서버와 맞는다: 보정 거리 p95 0.1m 이하', async () => {
  // 왕복 150ms와, 한쪽 길만 150ms인 더 나쁜 회선
  const [near, far] = await Promise.all([wire(75, 0.02, 1), wire(150, 0.02, 2)]);
  const runs = [near, near, far, far].map(async (url, i) => {
    const link = await enter(url);
    await play(link, 0.5, () => STILL);
    // 저마다의 차가 먼 자리에 있을 수 있다. 문 앞에서 시작한다
    const door = [...link.doors()].find(({ mine }) => mine)?.x ?? Number.NaN;
    if (i % 2) {
      link.room.send('put', [door, 2]);
      await play(link, 1, () => STILL);
    }
    const corrections: number[] = [];
    link.onCorrect((metres) => corrections.push(metres));
    let doors = 0;
    let rolls = 0;
    let far = 0;
    let within = 0;
    await play(link, 12, i % 2 ? commute(door) : wander(i), (at, dt) => {
      if (at.within === 1 && within < 1) doors++;
      if (at.gait === 'roll') rolls++;
      if (at.gait !== 'idle') far += dt;
      within = at.within;
    });
    return { corrections, doors, rolls, far };
  });
  const played = await Promise.all(runs);
  const report = played.map(({ corrections: c }) => `${c.length}번 p95 ${p95(c)} 최대 ${Math.max(...c)}`);
  played.forEach(({ corrections, doors, rolls, far }, i) => {
    expect(corrections.length).toBeGreaterThan(120);
    expect(p95(corrections), report[i]).toBeLessThanOrEqual(0.1);
    // 같은 셈이면 회선이 나빠도 어긋날 까닭이 없다. 시험하는 컴퓨터가 멈칫한 몫만 봐준다
    expect(corrections.filter((metres) => metres > 1e-6).length, report[i]).toBeLessThan(
      corrections.length / 100,
    );
    // 가만히 서 있거나 벽에 붙어 있어서 맞은 것이 아니다
    expect(far).toBeGreaterThan(5);
    if (i % 2) expect(doors).toBeGreaterThan(0);
    else expect(rolls).toBeGreaterThan(5);
  });
}, 40_000);

test.concurrent('남들은 끊기지 않고 움직이고, 멈추면 서버의 자리에 선다', async () => {
  const url = await wire(75, 0);
  const [walker, watcher] = await Promise.all([enter(url), enter(url)]);
  const id = walker.room.sessionId;
  const seen: { x: number; z: number; dt: number; gait: Seen['gait'] }[] = [];
  const spot = (): Seen | undefined => [...watcher.others()].find(([other]) => other === id)?.[1];
  const anywhere = wander(9);
  // 자기 차에 들어가면 밖에서는 보이지 않는다. 문 앞까지 가지 않는다
  const steer = (at: Mover, t: number): Steer => {
    const way = anywhere(at, t);
    return at.z < 1.6 ? { ...way, z: Math.abs(way.z) } : way;
  };
  const watching = play(
    watcher,
    8,
    () => STILL,
    (_, dt) => {
      const at = spot();
      if (at) seen.push({ x: at.x, z: at.z, dt, gait: at.gait });
    },
  );
  const end = await play(walker, 8, (at, t) => (t < 6.5 ? steer(at, t) : STILL));
  await watching;
  const moves = seen.slice(1).map(({ x, z, dt }, i) => {
    const before = seen[i];
    return { dt, metres: before ? Math.hypot(x - before.x, z - before.z) : 0 };
  });
  // 걸음과 자리가 함께 온다: 멈춘 자세로 미끄러지지 않는다
  const sliding = moves.filter(({ metres, dt }, i) => seen[i + 1]?.gait === 'idle' && metres > 0.5 * dt);
  expect(sliding.length / moves.length).toBeLessThan(0.03);
  const walked = moves.reduce((sum, { metres }) => sum + metres, 0);
  const moving = moves.filter(({ metres }) => metres > 1e-6);
  // 보간하지 않으면 전송이 올 때마다, 곧 세 프레임에 한 번씩 0.165m 넘게 뛴다. 시험하는 컴퓨터가 멈칫한 몫만 봐준다
  const smooth = moving.filter(({ metres, dt }) => metres < ROLL.speed * dt + 0.05).length / moving.length;
  expect(smooth).toBeGreaterThan(0.95);
  expect(walked).toBeGreaterThan(5);
  const last = spot();
  expect(Math.hypot((last?.x ?? 99) - end.x, (last?.z ?? 99) - end.z)).toBeLessThan(0.01);
}, 20_000);

test.concurrent('서버가 밀면 가까운 거리는 미끄러지고 먼 거리는 바로 옮긴다', async () => {
  const link = await enter(await wire(75, 0));
  const shoved = async (metres: number): Promise<{ jump: number; total: number }> => {
    const from = await play(link, 1, () => STILL);
    link.room.send('shove', metres);
    let x = from.x;
    let jump = 0;
    const to = await play(
      link,
      1.2,
      () => STILL,
      (at) => {
        jump = Math.max(jump, Math.abs(at.x - x));
        x = at.x;
      },
    );
    return { jump, total: to.x - from.x };
  };
  const near = await shoved(0.6);
  expect(near.total).toBeCloseTo(0.6, 2);
  expect(near.jump).toBeLessThan(0.45);
  const far = await shoved(3);
  expect(far.total).toBeCloseTo(3, 2);
  expect(far.jump).toBeGreaterThan(2.9);
}, 20_000);

test.concurrent('입력을 빨리 보내도 빨라지지 않고, 잘못된 값은 멈춤으로 읽는다', async () => {
  const link = await enter(await wire(5, 0));
  const from = await play(link, 0.5, () => STILL);
  const input = link.room.input();
  // 정상의 다섯 배로 2초 동안 오른쪽으로 달린다
  Object.assign(input.data, { moveX: 1, moveZ: 0, buttons: 0 });
  const began = performance.now();
  while (performance.now() - began < 2000) {
    input.send();
    await new Promise((done) => setTimeout(done, 10));
  }
  Object.assign(input.data, { moveX: Number.NaN, moveZ: Number.POSITIVE_INFINITY });
  input.send();
  await new Promise((done) => setTimeout(done, 1500));
  const me = link.room.state.players.get(link.room.sessionId);
  const metres = (me?.x ?? 0) - from.x;
  expect(metres).toBeGreaterThan(SPEED.walk * 1.8);
  // 처음에 모아 둔 몫(0.5초)과 버리고 남은 줄(0.5초)까지가 한도다
  expect(metres).toBeLessThan(SPEED.walk * 3.2);
  expect(free(MARKET.street, me?.x ?? 99, me?.z ?? 99)).toBe(true);
}, 20_000);

test.concurrent('모르는 토큰으로는 들어가지 못한다', async () => {
  const url = await wire(5, 0);
  for (const token of ['', 'nobody'])
    await expect(enterZone({ url, token, zone: 'neon-shallows' })).rejects.toThrow('unknown');
});

test.concurrent('틱보다 짧게 누른 키도 한 걸음은 걷는다', async () => {
  const link = await enter(await wire(5, 0));
  const from = await play(link, 0.5, () => STILL);
  let frames = 0;
  // 한 프레임만 누른다
  const to = await play(link, 0.6, () => (frames++ === 5 ? { x: 1, z: 0, fast: false } : STILL));
  expect(to.x - from.x).toBeCloseTo(SPEED.walk / 20, 3);
});

test.concurrent('서버가 모르는 계정이면 새로 받아 들어가고, 너무 늦으면 기다리지 않는다', async () => {
  const url = await wire(5, 0);
  const kept = new Map([['caravan.account', JSON.stringify({ token: 'old', recoveryCode: 'code' })]]);
  const shelf = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  const link = await joinZone(url, 'neon-shallows', shelf);
  links.push(link);
  expect(link.alive).toBe(true);
  expect(kept.get('caravan.account')).not.toContain('old');
  expect(kept.get('caravan.account.lost')).toContain('old');
  await expect(within(20, joinZone(await wire(200, 0), 'neon-shallows', shelf))).rejects.toThrow('20ms');
});

// 차는 지역 모두에게 보낸다. 다른 시험의 차가 오가지 않을 때 혼자 재야 한다
test('먼 사람은 보내지 않고, 가까워지면 제자리에서 나타난다', async () => {
  const made = await badWire(port, { delay: 5, loss: 0, seed: 1 });
  wires.push(made);
  const [watcher, stranger] = await Promise.all([enter(made.url), enter(await wire(5, 0))]);
  const id = stranger.room.sessionId;
  // 상대는 화면을 돌리지 않는다: 입력이 없으니 지역 밖으로 밀려나도 그 자리에 있다
  const shove = (metres: number): void => stranger.room.send('shove', metres);
  const known = () => watcher.room.state.players.get(id);
  const shown = (): Neighbor | undefined => [...watcher.others()].find(([other]) => other === id)?.[1];
  const wait = (seconds: number) => play(watcher, seconds, () => STILL);
  /** 상대가 metres씩 스무 번 오가는 1초 동안 받은 양 */
  const heard = async (metres: number): Promise<number> => {
    const before = made.received();
    for (let i = 0; i < 20; i++) {
      shove(i % 2 ? -metres : metres);
      await wait(0.05);
    }
    return made.received() - before;
  };

  // 다른 시험의 사람들이 없는 곳에서 만난다
  for (const { room } of [watcher, stranger]) room.send('shove', 500);
  await wait(0.5);
  expect(watcher.room.state.players.size).toBe(2);
  expect(shown()).toMatchObject({ gait: 'idle', within: 0 });
  // 이름과 외형도 함께 온다. 외형은 그대로인 동안 같은 객체다
  expect(shown()?.name).toMatch(/^\S+ \S+( \d+)?$/);
  expect(shown()?.look).toEqual(await stranger.look);
  expect(shown()?.look).toBe(shown()?.look);
  // 셈에만 드는 값은 나에게만 온다
  expect(known()?.rollLeft).toBeUndefined();
  expect(known()?.held).toBeUndefined();
  expect(watcher.room.state.players.get(watcher.room.sessionId)).toMatchObject({ rollLeft: 0, held: false });
  const near = await heard(0.1);

  shove(100);
  await wait(0.4);
  expect(known()).toBeUndefined();
  expect(shown()).toBeUndefined();
  const far = await heard(0.1);
  const quiet = await heard(0);
  // 먼 사람이 움직여도 아무도 움직이지 않을 때와 같다. 전송 두어 번(한 번에 11바이트쯤)의 어긋남만 봐준다
  expect(Math.abs(far - quiet), `가까이 ${near}, 멀리 ${far}, 고요 ${quiet}`).toBeLessThan(40);
  expect(near - quiet, `가까이 ${near}, 멀리 ${far}, 고요 ${quiet}`).toBeGreaterThan(150);

  shove(-80);
  const seen: number[] = [];
  await play(
    watcher,
    0.4,
    () => STILL,
    () => {
      const at = shown();
      if (at) seen.push(at.x);
    },
  );
  // 처음 나타난 순간부터 제자리다. 옛 자리에서 미끄러져 오지 않는다
  expect(seen.length).toBeGreaterThan(5);
  const there = stranger.room.state.players.get(id)?.x ?? 0;
  for (const x of seen) expect(x).toBeCloseTo(there, 6);
  await stranger.leave();
  links.splice(links.indexOf(stranger), 1);
  await wait(0.2);
  expect(known()).toBeUndefined();
  // 새로 온 사람이 나간 사람의 눈을 물려받지 않는다
  const newcomer = await enter(await wire(5, 0));
  await play(newcomer, 0.4, () => STILL);
  expect(newcomer.room.state.players.has(newcomer.room.sessionId)).toBe(true);
  expect(newcomer.room.state.players.has(watcher.room.sessionId)).toBe(false);
}, 20_000);

test.concurrent('말은 가까운 사람에게만 다듬어져 가고, 너무 빠르거나 빈 말은 돌려보낸다', async () => {
  const url = await wire(5, 0);
  const [speaker, near, far] = await Promise.all([enter(url), enter(url), enter(url)]);
  const heard = [speaker, near, far].map((link) => {
    const texts: string[] = [];
    link.onSaid(({ from, text }) => {
      if (from === speaker.room.sessionId) texts.push(text);
    });
    return texts;
  });
  for (const { room } of [speaker, near]) room.send('shove', 1000);
  await new Promise((done) => setTimeout(done, 300));
  expect(await speaker.say('  안녕, 씨발  ')).toEqual({ ok: true });
  for (const bad of ['', '\u200b', '가'.repeat(201)])
    expect(await speaker.say(bad)).toEqual({ ok: false, reason: 'bad' });
  for (const odd of [null, 7, { text: 3 }, 'text'])
    expect(await speaker.room.request('chat', odd)).toEqual({ ok: false, reason: 'bad' });
  const replies = await Promise.all(['2', '3', '4', '5', '6', '7'].map((text) => speaker.say(text)));
  expect(replies.filter(({ ok }) => ok)).toHaveLength(4);
  expect(replies.at(-1)).toEqual({ ok: false, reason: 'fast' });
  await new Promise((done) => setTimeout(done, 200));
  expect(heard).toEqual([['안녕, **', '2', '3', '4', '5'], ['안녕, **', '2', '3', '4', '5'], []]);
});

test.concurrent('차단한 사람의 말과 감정표현은 다시 접속해도 오지 않고, 풀면 다시 온다', async () => {
  const url = await wire(5, 0);
  const guest = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as { token: string };
  const come = async (): Promise<{ link: ZoneLink; got: (string | number)[] }> => {
    const link = await enterZone({ url, token: guest.token, zone: 'neon-shallows' });
    links.push(link);
    const got: (string | number)[] = [];
    link.onSaid(({ from, text }) => from === rude.room.sessionId && got.push(text));
    link.onEmoted(({ from, kind }) => from === rude.room.sessionId && got.push(kind));
    await pause();
    return { link, got };
  };
  const pause = () => new Promise((done) => setTimeout(done, 200));
  const rude = await enter(url);
  const id = rude.room.sessionId;
  const first = await come();
  expect(await first.link.about(id)).toEqual({ ok: true, blocked: false });
  await rude.say('하나');
  expect(await rude.emote(4)).toEqual({ ok: true });
  expect(await first.link.block(id, true)).toEqual({ ok: true, blocked: true });
  await rude.say('둘');
  await pause();
  expect(first.got).toEqual(['하나', 4]);
  await first.link.leave();
  links.splice(links.indexOf(first.link), 1);

  const second = await come();
  expect(await second.link.about(id)).toEqual({ ok: true, blocked: true });
  await rude.emote(1);
  expect(await second.link.block(id, false)).toEqual({ ok: true, blocked: false });
  await rude.say('셋 시발');
  await pause();
  expect(second.got).toEqual(['셋 **']);

  // 신고는 되고, 잘못된 부탁과 나 자신에 대한 부탁은 되지 않는다
  expect(await second.link.report(id, 'abuse')).toEqual({ ok: true, blocked: false });
  const { room } = second.link;
  // 듣지 않은 '둘'은 붙지 않고, 지난 접속에서 들은 '하나'는 붙는다
  const filed = await room.request('reports');
  expect(filed).toMatchObject([{ reason: 'abuse', said: [{ text: '하나' }, { text: '셋 시발' }] }]);
  for (const [type, message] of [
    ['report', { id, reason: 'hate' }],
    ['report', { id: 'nobody', reason: 'spam' }],
    ['block', { id: room.sessionId, on: true }],
    ['block', { id }],
    ['emote', { kind: 8 }],
    ['emote', { kind: -1 }],
    ['emote', null],
  ] as const)
    expect(await room.request(type, message)).toEqual({ ok: false, reason: 'bad' });
});

test.concurrent('같은 요청 100개를 한꺼번에 보내도 물건은 한 번만 옮겨지고, 다시 접속해도 그대로다', async () => {
  const url = await wire(5, 0);
  const guest = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as { token: string };
  const come = () => enterZone({ url, token: guest.token, zone: 'neon-shallows' });
  const { room } = await come();
  const opId = '3f0c5b0e-6c1d-4a57-9a0b-3a1f4f1d2c55';
  const move = { opId, item: 'lamp', qty: 1, to: 'storage' };
  expect(await room.request('items')).toEqual({ ok: true, bag: [], storage: [] });
  await room.request('grant', ['lamp', 3]);
  // 밖에서는 창고에 손이 닿지 않는다
  expect(await room.request('stow', move)).toEqual({ ok: false, reason: 'far' });
  room.send('indoors');
  const moved = { ok: true, bag: [{ item: 'lamp', qty: 2 }], storage: [{ item: 'lamp', qty: 1 }] };
  const replies = await Promise.all(Array.from({ length: 100 }, () => room.request('stow', move)));
  // 너무 잦은 것은 돌려보낸다. 받아들인 것은 모두 같은 답이다
  const taken = replies.filter((reply) => (reply as { reason?: string }).reason !== 'fast');
  expect(taken.length).toBeGreaterThan(10);
  for (const reply of taken) expect(reply).toEqual(moved);

  const again = await come();
  links.push(again);
  expect(await again.room.request('items')).toEqual(moved);
  expect(await again.room.request('stow', move)).toEqual(moved);
  for (const wrong of [
    { ...move, qty: 0 },
    { ...move, qty: 1.5 },
    { ...move, qty: 2 },
    { ...move, item: 'toString' },
    { ...move, to: 'box' },
    { ...move, opId: 'again' },
    null,
  ])
    expect(await again.room.request('stow', wrong)).toEqual({ ok: false, reason: 'bad' });
  const more = { ...move, opId: '3f0c5b0e-6c1d-4a57-9a0b-3a1f4f1d2c56', qty: 3 };
  expect(await again.room.request('stow', more)).toEqual({ ok: false, reason: 'short' });
  expect(await again.room.request('items')).toEqual(moved);
});
