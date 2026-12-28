import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { CAMP_LAND } from '@caravan/content';
import type { Camper, Exterior, Mover, Paint, Steer } from '@caravan/shared';
import {
  ACCESS,
  boxBlock,
  exteriorCode,
  exteriorFrom,
  FIRST_EXTERIORS,
  FIRST_HOME,
  FIRST_PAINTS,
  floorplan,
  LOT,
  layoutFrom,
  paintFrom,
  perchesIn,
} from '@caravan/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';

const SERVER = join(import.meta.dirname, '../../server');
const STILL: Steer = { x: 0, z: 0, slow: false };
const IN: Steer = { x: 0, z: -1, slow: false };
const OUT: Steer = { x: 0, z: 1, slow: false };
const PATIENCE = 30_000;
const SPOTS = CAMP_LAND.camps.length;

let server: ChildProcess;
let url = '';
let links: ZoneLink[] = [];

// 자리는 12곳뿐이라 다른 시험과 서버를 나누지 않고, 시험을 차례로 돌린다
beforeAll(async () => {
  server = spawn(process.execPath, ['test/zone-server.ts'], {
    cwd: SERVER,
    env: { ...process.env, ZONE_LAND: 'camp' },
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

interface Guest {
  link: ZoneLink;
  readonly enter: () => Promise<ZoneLink>;
  /** 서버의 답으로 고쳐진 거리, m */
  corrections: number[];
}

async function guest(): Promise<Guest> {
  const made = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as { token: string };
  const enter = async (): Promise<ZoneLink> => {
    const link = await enterZone({ url, token: made.token, zone: 'neon-shallows', land: CAMP_LAND });
    links.push(link);
    await link.look;
    return link;
  };
  const link = await enter();
  const corrections: number[] = [];
  link.onCorrect((metres) => corrections.push(metres));
  return { link, enter, corrections };
}

/** 모두를 함께 ms 동안 화면처럼 돌린다. 적지 않은 사람은 서 있는다 */
async function play(ms: number, steers: ReadonlyMap<ZoneLink, Steer> = new Map()): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    for (const link of links)
      if (link.alive) at.set(link, link.frame(performance.now(), steers.get(link) ?? STILL));
    await new Promise((done) => setTimeout(done, 1000 / 60));
  }
}
const at = new WeakMap<ZoneLink, Mover | null>();
/** 화면의 값에는 고친 거리를 좁히다 남은 아주 작은 꼬리가 있다 */
function where(link: ZoneLink): Partial<Mover> {
  const { within = Number.NaN, y = Number.NaN, home } = at.get(link) ?? {};
  return {
    within: Math.round(within * 1e6) / 1e6,
    y: Math.round(y * 1e6) / 1e6,
    ...(home !== undefined && { home }),
  };
}
async function until(what: string, there: () => boolean, ms = 6000): Promise<void> {
  const end = performance.now() + ms;
  while (!there()) {
    if (performance.now() > end) throw new Error(`기다려도 되지 않았다: ${what}`);
    await play(50);
  }
}

const campers = (link: ZoneLink): Map<string, Camper> => new Map(link.campers);
const mine = (link: ZoneLink): Camper | undefined => campers(link).get(link.own);
const doorOf = ({ spot }: { spot: number }) =>
  floorplan(FIRST_HOME, CAMP_LAND.camps[spot] ?? CAMP_LAND.lot).door;
const before = (link: ZoneLink, camper: Camper | undefined): void => {
  if (!camper) throw new Error('차가 없다');
  link.room.send('put', [doorOf(camper).x, 0.9]);
};
const sees = (link: ZoneLink, who: ZoneLink): boolean =>
  [...link.others()].some(([id]) => id === who.room.sessionId);

test(
  '열세 번째부터는 주차장이고, 주인이 떠난 자리는 치워져 기다리던 차가 선다',
  async () => {
    const guests: Guest[] = [];
    for (let i = 0; i < SPOTS + 2; i++) guests.push(await guest());
    const [first, second] = guests as [Guest, Guest];
    const [waiting, last] = guests.slice(-2) as [Guest, Guest];
    await play(200);
    const spots = guests.map(({ link }) => mine(link)?.spot);
    expect(new Set(spots.slice(0, SPOTS)).size).toBe(SPOTS);
    expect(spots.slice(SPOTS)).toEqual([LOT, LOT]);
    expect(campers(second.link).size).toBe(SPOTS + 2);

    // 주차장의 문은 하나지만 저마다 자기 차에 들어가고, 서로 보이지 않는다
    before(waiting.link, mine(waiting.link));
    before(last.link, mine(last.link));
    await play(300);
    expect(sees(waiting.link, last.link)).toBe(true);
    await play(900, new Map([waiting, last].map(({ link }) => [link, IN])));
    for (const { link } of [waiting, last]) expect(where(link)).toMatchObject({ within: 1, home: link.own });
    await play(200);
    expect(sees(waiting.link, last.link)).toBe(false);
    let heard = 0;
    last.link.onSaid(() => heard++);
    expect(await waiting.link.say('거기 있어요?')).toEqual({ ok: true });
    await play(200);
    expect(heard).toBe(0);
    // 자기 차이므로 창고가 열린다
    expect(await waiting.link.room.request('grant', ['lamp', 2])).toBeTruthy();
    const stowed = { opId: crypto.randomUUID(), item: 'lamp', qty: 1, to: 'storage' } as const;
    expect(await waiting.link.stow(stowed)).toMatchObject({ ok: true });

    // 자리가 나도 사람이 탄 차는 옮기지 않는다. 밖으로 나오면 먼저 온 차가 옮겨진다
    const freed = mine(first.link)?.spot;
    await first.link.leave();
    await until('떠난 차가 치워진다', () => campers(second.link).size === SPOTS + 1);
    await play(1300);
    expect(mine(waiting.link)?.spot).toBe(LOT);
    await play(900, new Map([[waiting.link, OUT]]));
    await until('기다리던 차가 선다', () => mine(waiting.link)?.spot === freed);
    expect(mine(last.link)?.spot).toBe(LOT);

    // 차를 두고 새로 고쳐도 그 차다
    const { own } = waiting.link;
    waiting.link = await waiting.enter();
    await play(200);
    expect(waiting.link.own).toBe(own);
    expect(mine(waiting.link)?.spot).toBe(freed);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '허락한 차에만 들어가고, 내보내면 다시 들어오지 못한다. 예측은 어긋나지 않는다',
  async () => {
    const host = await guest();
    const visitor = await guest();
    const push = new Map([[visitor.link, IN]]);
    await until('앞 시험의 차들이 치워지고 둘 다 자리를 얻는다', () => {
      const vans = campers(host.link);
      return vans.size === 2 && [...vans.values()].every(({ spot }) => spot !== LOT);
    });
    const van = mine(host.link);
    before(visitor.link, van);
    host.link.room.send('indoors');
    await play(500);
    // 문을 밀어도 들어가지 못한다
    visitor.corrections.length = 0;
    await play(800, push);
    expect(where(visitor.link)).toMatchObject({ within: 0, home: '' });

    // 안팎으로 말이 새지 않는다
    const heard: string[] = [];
    host.link.onSaid(({ text }) => heard.push(text));
    expect(await visitor.link.say('똑똑')).toEqual({ ok: true });
    // 밀던 입력이 가는 도중에 문이 열리면 한 번은 고쳐진다. 손을 떼고 기다린다
    await play(200);
    expect(await host.link.allow('anyone')).toEqual({ ok: true });
    await play(200);
    expect(ACCESS[mine(host.link)?.access ?? 0]).toBe('anyone');
    await play(900, push);
    expect(where(visitor.link)).toMatchObject({ within: 1, home: host.link.own });
    expect(sees(host.link, visitor.link)).toBe(true);
    expect(sees(visitor.link, host.link)).toBe(true);
    expect(await visitor.link.say('안녕하세요')).toEqual({ ok: true });
    await play(200);
    expect(heard).toEqual(['안녕하세요']);
    // 문을 두 번 만나는 동안 한 번도 고쳐지지 않았다
    expect(visitor.corrections.length).toBeGreaterThan(20);
    expect(Math.max(...visitor.corrections)).toBeLessThan(0.01);

    // 남의 창고는 열리지 않는다
    expect(await visitor.link.room.request('grant', ['lamp', 2])).toBeTruthy();
    const stowed = { opId: crypto.randomUUID(), item: 'lamp', qty: 1, to: 'storage' } as const;
    expect(await visitor.link.stow(stowed)).toEqual({ ok: false, reason: 'far' });

    // 손님은 주인을 내보낼 수 없고, 나도 나를 내보낼 수 없다
    expect(await visitor.link.kick(host.link.room.sessionId)).toEqual({ ok: false, reason: 'bad' });
    expect(await host.link.kick(host.link.room.sessionId)).toEqual({ ok: false, reason: 'bad' });
    // 권한을 좁혀도 안의 손님은 그대로 있는다
    expect(await host.link.allow('solo')).toEqual({ ok: true });
    await play(300);
    expect(where(visitor.link)).toMatchObject({ within: 1 });
    expect(await host.link.allow('anyone')).toEqual({ ok: true });

    expect(await host.link.kick(visitor.link.room.sessionId)).toEqual({ ok: true });
    await play(900);
    expect(where(visitor.link)).toMatchObject({ within: 0, home: '' });
    expect(await host.link.kick(visitor.link.room.sessionId)).toEqual({ ok: false, reason: 'bad' });
    visitor.corrections.length = 0;
    await play(900, push);
    expect(where(visitor.link)).toMatchObject({ within: 0, home: '' });
    expect(Math.max(...visitor.corrections)).toBeLessThan(0.01);
    // 새로 들어와도 마찬가지이고, 출입을 다시 정하면 풀린다
    visitor.link = await visitor.enter();
    const again = new Map([[visitor.link, IN]]);
    await play(900, again);
    expect(where(visitor.link)).toMatchObject({ within: 0 });
    await host.link.allow('anyone');
    await play(900, again);
    expect(where(visitor.link)).toMatchObject({ within: 1, home: host.link.own });

    // 정한 것은 차에 남는다. 주인이 떠나 차가 치워지면 손님은 문 앞에 선다
    await host.link.leave();
    await until('차가 치워진다', () => campers(visitor.link).size === 1);
    await play(300);
    expect(where(visitor.link)).toMatchObject({ within: 0, home: '', y: 0 });
    host.link = await host.enter();
    await play(200);
    expect(ACCESS[mine(host.link)?.access ?? 0]).toBe('anyone');
    expect(await host.link.room.request('access', { to: 'everyone' })).toEqual({ ok: false, reason: 'bad' });
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '가구를 놓고 옮기면 안의 사람들이 새 배치로 걷고, 주인만 할 수 있다',
  async () => {
    const [host, visitor] = [await guest(), await guest()];
    await until('둘 다 자리를 얻는다', () => {
      const vans = campers(host.link);
      return vans.size === 2 && [...vans.values()].every(({ spot }) => spot !== LOT);
    });
    const layoutIn = (link: ZoneLink) => layoutFrom(campers(link).get(host.link.own)?.layout ?? '');
    const idOf = (kind: string) => layoutIn(host.link).find((piece) => piece.kind === kind)?.id ?? 0;
    const ask = (who: Guest, type: string, message: object) => who.link.room.request(type, message);
    const { door } = { door: doorOf(mine(host.link) as Camper) };
    expect(layoutIn(visitor.link).map(({ kind }) => kind)).toEqual(FIRST_HOME.map(({ kind }) => kind));

    // 밖에서는 만질 수 없다
    const middle = { column: 13, row: 6, turn: 0 };
    expect(await ask(host, 'move', { id: idOf('chest'), ...middle })).toEqual({ ok: false, reason: 'far' });
    before(visitor.link, mine(host.link));
    host.link.room.send('indoors');
    await host.link.allow('anyone');
    await play(300);
    await play(900, new Map([[visitor.link, IN]]));
    expect(where(visitor.link)).toMatchObject({ within: 1, home: host.link.own });
    // 손님은 남의 가구를 만질 수 없다. 자기 차에 있지 않으므로 멀다고만 듣는다
    expect(await ask(visitor, 'move', { id: idOf('chest'), ...middle })).toEqual({
      ok: false,
      reason: 'far',
    });
    // 문 안쪽에 선 두 사람 위에는 놓을 수 없다
    expect(await ask(host, 'move', { id: idOf('chest'), column: 18, row: 7, turn: 0 })).toEqual({
      ok: false,
      reason: 'person',
    });
    for (const [type, message] of [
      ['move', { id: idOf('chest'), column: 1.5, row: 0, turn: 0 }],
      ['move', { id: idOf('chest'), column: 1, row: 0, turn: 4 }],
      ['place', { opId: crypto.randomUUID(), item: 'jukebox', from: 'bag', ...middle }],
      ['remove', { id: idOf('chest') }],
    ] as const)
      expect(await ask(host, type, message)).toEqual({ ok: false, reason: 'bad' });

    // 손님의 왼쪽에 궤짝을 놓으면 손님이 그 앞에서 멈춘다. 예측도 같은 배치를 본다
    expect(await ask(host, 'move', { id: idOf('chest'), ...middle })).toMatchObject({ ok: true });
    await play(300);
    expect(layoutIn(visitor.link)).toEqual(layoutIn(host.link));
    visitor.corrections.length = 0;
    await play(1500, new Map([[visitor.link, { x: -1, z: 0, slow: false }]]));
    const stopped = at.get(visitor.link)?.x ?? Number.NaN;
    // 궤짝의 오른쪽 끝은 (10 + 16칸)텍셀이고 발의 반폭은 0.2m다
    const edge = door.x + (10 + 16 * 8 - 166) / 32 + 0.2;
    expect(stopped).toBeGreaterThan(edge - 0.001);
    expect(stopped).toBeLessThan(edge + 0.15);
    expect(visitor.corrections.length).toBeGreaterThan(20);
    expect(Math.max(...visitor.corrections)).toBeLessThan(0.01);

    // 같은 부탁이 겹쳐 가도 한 번만 치운다. 위의 지구본도 함께 창고로 간다
    const take = { opId: crypto.randomUUID(), id: idOf('shelf') };
    const taken = await Promise.all([1, 2, 3].map(() => ask(host, 'remove', take)));
    for (const reply of taken)
      expect(reply).toEqual({
        ok: true,
        bag: [],
        storage: [
          { item: 'globe', qty: 1 },
          { item: 'shelf', qty: 1 },
        ],
      });
    const put = { opId: crypto.randomUUID(), item: 'globe', from: 'storage' };
    expect(await ask(host, 'place', { ...put, column: 0, row: 0, turn: 0 })).toEqual({
      ok: false,
      reason: 'room',
    });
    expect(await ask(host, 'place', { ...put, column: 13, row: 7, turn: 0 })).toMatchObject({ ok: true });
    await play(200);
    const layout = layoutIn(visitor.link);
    expect(layout).toHaveLength(FIRST_HOME.length - 1);

    // 새로 들어와도 그대로다
    host.link = await host.enter();
    await play(300);
    expect(layoutIn(host.link)).toEqual(layout);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '칠하면 남에게도 보이고, 차가 치워진 뒤 다시 들어와도 남는다',
  async () => {
    const [host, visitor] = [await guest(), await guest()];
    await until('둘 다 자리를 얻는다', () => {
      const vans = campers(host.link);
      return vans.size === 2 && [...vans.values()].every(({ spot }) => spot !== LOT);
    });
    const seen = (link: ZoneLink) => paintFrom(campers(link).get(host.link.own)?.paint ?? '');
    // 처음 칠은 여덟 가운데 하나이고, 둘이 같은 것을 본다
    expect(FIRST_PAINTS).toContainEqual(seen(host.link));
    expect(seen(visitor.link)).toEqual(seen(host.link));

    const theirs = mine(visitor.link)?.paint;
    const to: Paint = { colors: [11, 7, 3], decals: [4, 9] };
    expect(await host.link.paint(to)).toEqual({ ok: true });
    await play(200);
    expect(seen(host.link)).toEqual(to);
    expect(seen(visitor.link)).toEqual(to);
    expect(mine(visitor.link)?.paint).toBe(theirs);

    // 잇달아 부탁하면 나중 것이 남고, 칠할 수 없는 값은 아무것도 바꾸지 않는다
    const last: Paint = { colors: [8, 9, 10], decals: [0, 11] };
    await Promise.all([host.link.paint(to), host.link.paint(last)]);
    for (const wrong of [{ colors: [0, 1, 99], decals: [0, 0] }, 'red', null])
      expect(await host.link.room.request('paint', { to: wrong })).toEqual({ ok: false, reason: 'bad' });
    await play(200);
    expect(seen(visitor.link)).toEqual(last);

    // 새로 고쳐도, 차가 치워진 뒤에 돌아와도 그대로다
    host.link = await host.enter();
    await play(200);
    expect(seen(visitor.link)).toEqual(last);
    await host.link.leave();
    await until('차가 치워진다', () => campers(visitor.link).size === 1);
    host.link = await host.enter();
    await play(200);
    expect(seen(host.link)).toEqual(last);
    expect(seen(visitor.link)).toEqual(last);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '마당에 의자를 내놓으면 남도 보고, 다시 들어와도 남는다',
  async () => {
    const [host, visitor] = [await guest(), await guest()];
    await until('둘 다 자리를 얻는다', () => {
      const vans = campers(host.link);
      return vans.size === 2 && [...vans.values()].every(({ spot }) => spot !== LOT);
    });
    const seen = (link: ZoneLink) => exteriorFrom(campers(link).get(host.link.own)?.exterior ?? '');
    expect(FIRST_EXTERIORS).toContainEqual(seen(host.link));
    const bare: Exterior = { roof: [0, 0, 0, 0, 0], awning: 1, yard: [0, 0], lights: 0 };
    expect(await host.link.outfit(bare)).toEqual({ ok: true });
    await play(200);
    expect(seen(visitor.link)).toEqual(bare);

    const chairs: Exterior = { roof: [8, 9, 10, 11, 1], awning: 3, yard: [2, 5], lights: 2 };
    const old: Exterior = { ...chairs, lights: 1 };
    // 잇달아 부탁하면 나중 것이 남는다
    await Promise.all([host.link.outfit(old), host.link.outfit(chairs)]);
    for (const wrong of [{ ...chairs, awning: 99 }, { roof: [] }, null])
      expect(await host.link.room.request('outfit', { to: wrong })).toEqual({ ok: false, reason: 'bad' });
    await play(200);
    expect(seen(visitor.link)).toEqual(chairs);

    host.link = await host.enter();
    await play(200);
    expect(exteriorCode(seen(host.link) ?? bare)).toBe(exteriorCode(chairs));
    await host.link.leave();
    await until('차가 치워진다', () => campers(visitor.link).size === 1);
    host.link = await host.enter();
    await play(200);
    expect(seen(visitor.link)).toEqual(chairs);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '한 소파에 나란히 앉고, 한 자리에는 한 사람만 앉으며, 걸으면 일어난다',
  async () => {
    const [host, visitor] = [await guest(), await guest()];
    const both = [host.link, visitor.link] as const;
    await until('둘 다 자리를 얻는다', () => {
      const vans = campers(host.link);
      return vans.size === 2 && [...vans.values()].every(({ spot }) => spot !== LOT);
    });
    expect(await visitor.link.rest('sit:0.00:0.00')).toEqual({ ok: false, reason: 'far' });
    expect(await visitor.link.room.request('rest', { at: 3 })).toEqual({ ok: false, reason: 'bad' });
    await host.link.allow('anyone');
    before(visitor.link, mine(host.link));
    before(host.link, mine(host.link));
    await play(300);
    await play(900, new Map(both.map((link) => [link, IN])));
    for (const link of both) expect(where(link)).toMatchObject({ within: 1, home: host.link.own });

    // 소파는 문의 오른쪽 안에 있다. 상을 돌아 그 앞까지 간다
    const camp = CAMP_LAND.camps[mine(host.link)?.spot ?? 0] ?? 0;
    const sofa = host.link.perches().filter(({ rest, x }) => rest === 'sit' && x > camp + 1);
    expect(sofa).toHaveLength(2);
    expect(sofa.map(({ id }) => id)).toEqual(
      perchesIn(FIRST_HOME, camp)
        .filter(({ rest, x }) => rest === 'sit' && x > camp + 1)
        .map(({ id }) => id),
    );
    const [left, right] = sofa as [(typeof sofa)[0], (typeof sofa)[0]];
    // 문간에서는 멀다
    expect(await host.link.rest(left.id)).toEqual({ ok: false, reason: 'far' });
    await play(1400, new Map(both.map((link) => [link, IN])));
    await play(500, new Map(both.map((link) => [link, { x: 1, z: 0, slow: false }])));
    await play(200);
    const stood = both.map((link) => ({ x: at.get(link)?.x ?? 0, z: at.get(link)?.z ?? 0 }));

    // 동시에 같은 자리를 부탁하면 한 사람만 앉는다
    const replies = await Promise.all(both.map((link) => link.rest(left.id)));
    expect(replies.filter(({ ok }) => ok)).toHaveLength(1);
    expect(replies).toContainEqual({ ok: false, reason: 'taken' });
    const first = replies[0]?.ok ? 0 : 1;
    const [sitter, other] = first ? [visitor, host] : [host, visitor];
    expect(await other.link.rest(right.id)).toEqual({ ok: true });
    await play(500);
    expect(at.get(sitter.link)).toMatchObject({ gait: 'sit', x: expect.closeTo(left.x, 3) });
    for (const [link, perch] of [
      [sitter.link, right],
      [other.link, left],
    ] as const) {
      const [, seen] = [...link.others()][0] ?? [];
      expect(seen).toMatchObject({
        gait: 'sit',
        heading: expect.closeTo(perch.heading, 5),
        x: expect.closeTo(perch.x, 3),
        z: expect.closeTo(perch.z, 3),
      });
    }

    // 앉아 있는 동안과 일어서는 동안 예측이 어긋나지 않는다
    sitter.corrections.length = 0;
    await play(400);
    await play(250, new Map([[sitter.link, OUT]]));
    await play(300);
    expect(sitter.corrections.length).toBeGreaterThan(5);
    expect(Math.max(...sitter.corrections)).toBeLessThan(0.01);
    expect(at.get(sitter.link)).toMatchObject({ gait: 'idle', x: expect.closeTo(stood[first]?.x ?? 0, 1) });

    // 앉은 소파를 치우면 제자리에서 일어선다
    if (other === visitor) expect(await host.link.rest(left.id)).toEqual({ ok: true });
    const piece = layoutFrom(mine(host.link)?.layout ?? '').find(({ kind }) => kind === 'sofa');
    const gone = { opId: crypto.randomUUID(), id: piece?.id ?? 0 };
    expect(await host.link.remove(gone)).toMatchObject({ ok: true });
    await play(400);
    for (const link of both) expect(at.get(link)?.gait).toBe('idle');
    // 갇히지 않고 문으로 나간다
    await play(500, new Map(both.map((link) => [link, { x: -1, z: 0.4, slow: false }])));
    for (const link of both) expect(at.get(link)?.within).toBe(1);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);

test(
  '차 안의 사람은 길에 있는 사람에게 전해지고, 안에서 걸으면 그 자리도 옮겨진다. 다른 차 안에서는 모른다',
  async () => {
    const [host, passer] = [await guest(), await guest()];
    await play(300);
    before(host.link, mine(host.link));
    const near = mine(host.link);
    if (!near) throw new Error('차가 없다');
    passer.link.room.send('put', [doorOf(near).x - 2.5, 2.4]);
    await play(200);
    await play(1000, new Map([[host.link, IN]]));
    expect(where(host.link)).toMatchObject({ within: 1, home: host.link.own });
    await play(200);
    const seen = () => [...passer.link.others()].find(([id]) => id === host.link.room.sessionId)?.[1];
    expect(seen()).toMatchObject({ within: 1, home: host.link.own });
    const from = seen()?.x ?? Number.NaN;
    await play(600, new Map([[host.link, { x: -1, z: 0, slow: false }]]));
    await play(300);
    expect(from - (seen()?.x ?? Number.NaN)).toBeGreaterThan(0.3);
    expect(Math.abs((seen()?.x ?? 0) - (at.get(host.link)?.x ?? 0))).toBeLessThan(0.05);

    // 제 차에 들어가면 남의 차 안은 보이지 않고, 나오면 다시 보인다
    before(passer.link, mine(passer.link));
    await play(200);
    await play(1000, new Map([[passer.link, IN]]));
    expect(where(passer.link)).toMatchObject({ within: 1, home: passer.link.own });
    await play(200);
    expect(seen()).toBeUndefined();
    await play(1200, new Map([[passer.link, OUT]]));
    await play(200);
    expect(where(passer.link)).toMatchObject({ within: 0 });
    expect(seen()).toMatchObject({ within: 1 });
    for (const { link } of [host, passer]) await link.room.leave();
    links = links.filter((link) => link !== host.link && link !== passer.link);
  },
  PATIENCE,
);

test(
  '나눔 상자는 누구나 넣고 꺼내고, 마지막 하나를 둘이 한꺼번에 집어도 한 사람만 갖는다',
  async () => {
    const [host, one, two] = [await guest(), await guest(), await guest()];
    const all = [host, one, two].map(({ link }) => link);
    await play(300);
    const at = host.link.own;
    const van = mine(host.link);
    if (!van) throw new Error('차가 없다');
    const { left, right, front } = boxBlock(CAMP_LAND.camps[van.spot] ?? Number.NaN);
    const share = (link: ZoneLink, to: 'bag' | 'box', opId: string = crypto.randomUUID()) =>
      link.share({ opId, at, item: 'lamp', qty: 1, to });
    host.link.room.send('grant', ['lamp', 6]);
    // 손이 닿지 않으면 되지 않는다
    before(host.link, van);
    await play(200);
    expect(host.link.box()).toBeUndefined();
    expect(await share(host.link, 'box')).toEqual({ ok: false, reason: 'far' });
    for (const [i, link] of all.entries())
      link.room.send('put', [left + ((right - left) * i) / 2, front + 0.3]);
    await play(300);
    expect(one.link.box()).toMatchObject({ key: at, owner: van.owner, mine: false, holds: '' });
    expect(host.link.box()).toMatchObject({ mine: true });

    const count = async (link: ZoneLink): Promise<number> => {
      const reply = await link.items();
      return (reply.ok && reply.bag.find(({ item }) => item === 'lamp')?.qty) || 0;
    };
    for (let round = 0; round < 5; round++) {
      expect(await share(host.link, 'box')).toMatchObject({ ok: true, box: 'lamp:1' });
      await play(150);
      // 넣은 것이 모두에게 보인다
      for (const link of all) expect(link.box()?.holds).toBe('lamp:1');
      const replies = await Promise.all([one, two].map(({ link }) => share(link, 'bag')));
      expect(replies.filter(({ ok }) => ok)).toHaveLength(1);
      expect(replies.find(({ ok }) => !ok)).toEqual({ ok: false, reason: 'short' });
      await play(150);
      for (const link of all) expect(link.box()?.holds).toBe('');
    }
    expect((await count(one.link)) + (await count(two.link))).toBe(5);
    expect(await count(host.link)).toBe(1);

    // 같은 번호로 다시 부탁해도 한 번이고, 주인이 다시 들어와도 남아 있다
    const opId = crypto.randomUUID();
    await Promise.all([1, 2, 3].map(() => share(host.link, 'box', opId)));
    await host.link.leave();
    const again = await host.enter();
    await play(300);
    expect(new Map(again.campers).get(again.own)?.box).toBe('lamp:1');
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links = [];
  },
  PATIENCE,
);
