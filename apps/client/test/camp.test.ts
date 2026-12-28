import type { Camper, Paint } from '@caravan/shared';
import { ACCESS, FIRST_HOME, FIRST_PAINTS, LOT, layoutFrom, paintFrom } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { ZoneLink } from '../src/net/zone.ts';
import type { Guest } from './camping.ts';
import {
  at,
  before,
  campers,
  doorOf,
  guest,
  IN,
  links,
  mine,
  OUT,
  PATIENCE,
  play,
  SPOTS,
  sees,
  until,
  where,
} from './camping.ts';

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
    links.length = 0;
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
    links.length = 0;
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
    links.length = 0;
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
    links.length = 0;
  },
  PATIENCE,
);
