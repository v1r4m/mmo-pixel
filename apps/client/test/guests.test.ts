import type { Look } from '@caravan/shared';
import { DEFAULT_LOOKS, lookCode } from '@caravan/shared';
import { expect, test } from 'vitest';
import { computeLens, onScreen } from '../src/engine/lens.ts';
import { Guests } from '../src/entities/guests.ts';
import type { LookBank } from '../src/looks/bank.ts';
import { Slots } from '../src/looks/slots.ts';
import type { Neighbor } from '../src/net/zone.ts';
import type { Head } from '../src/ui/overheads.ts';
import { pick } from '../src/ui/personMenu.ts';
import { lasting, Speech } from '../src/ui/speech.ts';
import type { Tag } from '../src/ui/stack.ts';
import { stack } from '../src/ui/stack.ts';

/** 입은 수만 세는 옷장 */
function counting() {
  const worn = new Map<string, number>();
  const add = (look: Look, by: number): void => {
    worn.set(lookCode(look), (worn.get(lookCode(look)) ?? 0) + by);
  };
  const bank = {
    wear: (look: Look) => {
      add(look, 1);
      return { worn: { layer: DEFAULT_LOOKS.indexOf(look), row: 0 }, ready: Promise.resolve() };
    },
    shed: (look: Look) => add(look, -1),
  } as unknown as LookBank;
  return { bank, users: () => [...worn.values()].reduce((sum, n) => sum + n, 0) };
}

const [coat, apron] = DEFAULT_LOOKS as [Look, Look];
const someone = (over: Partial<Neighbor>): Neighbor => ({
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  gait: 'idle',
  within: 0,
  home: '',
  name: '젖은 우산',
  look: coat,
  ...over,
});

test('남들이 걸으면 다리가 걷고, 갈아입으면 옷이 바뀌고, 떠나면 옷을 돌려준다', () => {
  const { bank, users } = counting();
  const guests = new Guests(bank);
  guests.update(
    [
      ['a', someone({})],
      ['b', someone({ x: 3, look: undefined })],
    ],
    0.1,
    0,
  );
  expect(guests.people('')).toHaveLength(2);
  const [a] = guests.people('');
  guests.update([['a', someone({ x: 0.33, gait: 'run' })]], 0.1, 0.1);
  expect(guests.people('')).toEqual([a]);
  expect(a).toMatchObject({ x: 0.33, clip: 'run' });
  expect(a?.phase).toBeGreaterThan(0);
  expect(users()).toBe(1);
  guests.update([['a', someone({ x: 0.33, look: apron })]], 0.1, 0.2);
  expect(guests.people('')[0]).toBe(a);
  expect(a?.worn.layer).toBe(1);
  expect(users()).toBe(1);
  guests.update([], 0.1, 0.3);
  expect(guests.people('')).toEqual([]);
  expect(users()).toBe(0);
});

test('자리는 쓰는 동안 빼앗지 않고, 모자라면 가장 오래전에 돌려받은 것부터 비운다', () => {
  const slots = new Slots<string>(1, 2);
  expect(slots.take('a')).toEqual({ index: 1, fresh: true });
  expect(slots.take('a')).toEqual({ index: 1, fresh: false });
  expect(slots.take('b')).toEqual({ index: 2, fresh: true });
  expect(slots.take('c')).toBeUndefined();
  slots.give('b');
  // 돌려받은 뒤에도 남아 있다
  expect(slots.take('b')).toEqual({ index: 2, fresh: false });
  slots.give('b');
  slots.give('a');
  // 한 사람이 아직 입고 있다
  expect(slots.take('c')).toEqual({ index: 2, fresh: true });
  expect(slots.take('d')).toBeUndefined();
  slots.give('a');
  slots.give('c');
  expect(slots.take('d')).toEqual({ index: 1, fresh: true });
});

test('겹치는 이름표는 한 줄까지만 밀려 올라가고, 더 밀릴 것은 감춘다', () => {
  const tag = (x: number, y: number): Tag => ({ x, y, w: 60, h: 14, rise: 14 });
  expect(stack([tag(0, 100), tag(100, 100), tag(10, 100), tag(5, 95), tag(300, 0)])).toEqual([
    100,
    100,
    86,
    null,
    0,
  ]);
  const crowd = Array.from({ length: 12 }, (_, i) => tag(i * 17, 100 + ((i * 5) % 11)));
  const ys = stack(crowd);
  expect(ys.filter((y) => y !== null).length).toBeGreaterThan(3);
  crowd.forEach((a, i) => {
    const y = ys[i] ?? null;
    if (y === null) return;
    expect(a.y - y).toBeLessThanOrEqual(14);
    crowd.slice(0, i).forEach((b, j) => {
      const other = ys[j] ?? null;
      expect(other === null || Math.abs(a.x - b.x) >= 60 || Math.abs(y - other) >= 14).toBe(true);
    });
  });
});

test('말은 읽을 만큼 떠 있다가 사라지고, 한 사람에 세 마디까지다', () => {
  const speech = new Speech();
  for (const [i, text] of ['하나', '둘', '셋', '넷'].entries()) speech.hear('a', text, i);
  expect(speech.of('a', 10)).toEqual(['둘', '셋', '넷']);
  expect(speech.of('b', 10)).toEqual([]);
  expect(speech.of('a', 3 + lasting('넷') - 0.5)).toEqual(['넷']);
  expect(speech.of('a', 3 + lasting('넷'))).toEqual([]);
  expect(lasting('가'.repeat(200))).toBe(12_000);
  // 감정표현은 새것이 옛것을 대신한다
  for (const kind of [3, 5]) speech.hear('b', kind, 0);
  expect(speech.of('b', 1)).toEqual([5]);
});

test('겹쳐 선 사람을 누르면 앞사람을 고르고, 나와 벽 너머의 사람은 고르지 않는다', () => {
  const lens = computeLens(1920, 1080, { x: 0, y: 1, z: 0 });
  const head = (id: string, x: number, z: number, within = 0): Head => ({
    id,
    name: id,
    look: coat,
    gait: 'idle',
    x,
    y: 0,
    z,
    home: '',
    within,
  });
  const me = head('me', 0, 1);
  const others = [head('back', 0, -1), head('front', 0.1, 0), head('inside', 3, 0, 1), head('far', -3, 0)];
  const chest = (who: Head | undefined) => onScreen(lens, { x: who?.x ?? 0, y: 1, z: who?.z ?? 0 });
  const [, front, inside, far] = others;
  expect(pick(chest(front), me, others, lens)?.id).toBe('front');
  expect(pick(chest(far), me, others, lens)?.id).toBe('far');
  expect(pick(chest(inside), me, others, lens)).toBeUndefined();
  expect(pick([5, 5], me, others, lens)).toBeUndefined();
});

test('차에 다 들어간 사람은 밖에서 몸이 보이지 않고 창에 비친다. 같은 차 안에서는 몸이 보인다', () => {
  const guests = new Guests(counting().bank);
  const inside = { within: 1, home: 'c1' };
  guests.update(
    [
      ['a', someone(inside)],
      ['b', someone({ ...inside, within: 0.99 })],
      ['c', someone({})],
    ],
    0.1,
    0,
  );
  expect(guests.people('')).toHaveLength(2);
  expect(guests.people('c2')).toHaveLength(2);
  expect(guests.people('c1')).toHaveLength(3);
  expect(guests.lodgers.map(([home]) => home)).toEqual(['c1']);
});
