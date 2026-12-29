import { CAMP_LAND } from '@caravan/content';
import type { Exterior } from '@caravan/shared';
import {
  boxBlock,
  exteriorCode,
  exteriorFrom,
  FIRST_EXTERIORS,
  FIRST_HOME,
  LOT,
  layoutFrom,
  perchesIn,
} from '@caravan/shared';
import { expect, test } from 'vitest';
import type { ZoneLink } from '../src/net/zone.ts';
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
  until,
  where,
} from './camping.ts';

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
    links.length = 0;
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
    const sofa = host.link.perches().filter(({ rest, x, wheel }) => rest === 'sit' && x > camp + 1 && !wheel);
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
    await play(500, new Map(both.map((link) => [link, { x: 1, z: 0, fast: false }])));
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
    await play(500, new Map(both.map((link) => [link, { x: -1, z: 0.4, fast: false }])));
    for (const link of both) expect(at.get(link)?.within).toBe(1);
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links.length = 0;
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
    await play(600, new Map([[host.link, { x: -1, z: 0, fast: false }]]));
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
    links.splice(0, links.length, ...links.filter((link) => link !== host.link && link !== passer.link));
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
    links.length = 0;
  },
  PATIENCE,
);

test(
  '일행만 들어오는 차에 일행은 들어가고 남은 못 들어간다. 일행의 말은 멀어도 일행만 듣고, 새로 고쳐도 일행이다',
  async () => {
    const [host, friend, other] = [await guest(), await guest(), await guest()];
    await play(300);
    const van = mine(host.link);
    if (!van) throw new Error('차가 없다');
    const door = doorOf(van);
    for (const [i, { link }] of [host, friend, other].entries())
      link.room.send('put', [door.x + i * 0.3, 1.6]);
    await play(300);
    const id = (link: ZoneLink) => link.room.sessionId;
    expect(await host.link.allow('party')).toEqual({ ok: true });

    const called: string[] = [];
    friend.link.onInvited(({ from }) => called.push(from));
    // 부르지 않았는데 들어갈 수는 없다
    expect(await friend.link.answer(id(host.link), true)).toEqual({ ok: false, reason: 'late' });
    expect(await host.link.invite(id(friend.link))).toEqual({ ok: true });
    await play(150);
    expect(called).toEqual([id(host.link)]);
    expect(host.link.party).toEqual([]);
    expect(await friend.link.answer(called[0] ?? '', true)).toEqual({ ok: true });
    await play(150);
    expect(friend.link.party).toEqual([{ where: 'here', id: id(host.link), name: van.owner }]);
    expect(host.link.party).toMatchObject([{ where: 'here', id: id(friend.link) }]);
    expect(other.link.party).toEqual([]);
    expect(await other.link.invite(id(friend.link))).toEqual({ ok: false, reason: 'busy' });

    // 둘이 같은 문으로 걷는다. 예측도 서버와 같은 문을 연다
    const opens = (link: ZoneLink) => [...link.doors()].find(({ key }) => key === host.link.own)?.opens;
    expect([friend, other].map(({ link }) => opens(link))).toEqual([true, false]);
    for (const { link } of [friend, other]) before(link, van);
    await play(400);
    for (const one of [friend, other]) one.corrections.length = 0;
    await play(1000, new Map([friend, other].map(({ link }) => [link, IN])));
    expect(where(friend.link)).toMatchObject({ within: 1, home: host.link.own });
    expect(where(other.link)).toMatchObject({ within: 0, home: '' });
    for (const { corrections } of [friend, other]) expect(Math.max(...corrections)).toBeLessThan(0.01);

    // 차 안의 말은 길에 닿지 않지만 일행에게는 닿는다
    const heard: string[] = [];
    for (const [name, { link }] of Object.entries({ host, friend, other })) {
      link.onPartySaid(({ text }) => heard.push(`${name}:${text}`));
      link.onSaid(({ text }) => heard.push(`${name} 곁:${text}`));
    }
    expect(await friend.link.sayToParty('들어왔어요')).toEqual({ ok: true });
    expect(await other.link.sayToParty('저도요')).toEqual({ ok: false, reason: 'bad' });
    await play(150);
    expect(heard.sort()).toEqual(['friend:들어왔어요', 'host:들어왔어요']);

    // 새로 고쳐도 일행이고, 접속 번호가 새것으로 바뀐다
    const again = await friend.enter();
    await play(300);
    expect(host.link.party).toMatchObject([{ where: 'here', id: id(again) }]);
    expect(again.party).toHaveLength(1);
    // 떠나면 문이 닫힌다. 안에 있던 사람은 걸어 나온다
    expect(await again.part()).toEqual({ ok: true });
    await play(150);
    expect([host.link.party, again.party]).toEqual([[], []]);
    expect(where(again)).toMatchObject({ within: 1 });
    await play(1800, new Map([[again, OUT]]));
    expect(where(again)).toMatchObject({ within: 0 });
    await play(1000, new Map([[again, IN]]));
    expect(where(again)).toMatchObject({ within: 0 });
    await Promise.all(links.map((link) => link.alive && link.leave()));
    links.length = 0;
  },
  PATIENCE,
);
