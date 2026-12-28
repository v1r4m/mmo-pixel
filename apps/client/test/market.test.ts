import { MARKET } from '@caravan/content';
import { boxBlock, Camp, ONLY_HOME } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Hero } from '../src/entities/hero.ts';
import { free, standing, walk } from '../src/entities/hero.ts';
import { CAST } from '../src/scenes/market.ts';

const { street: STREET, camps, lot } = MARKET;
/** 자리가 모두 차고 마당마다 의자를 내놓은 길. 내 차는 spot에 있다 */
const YARDS = '1.1.1.1.1.1.1.1.1';
const full = (spot: number) => {
  const camp = new Camp(MARKET);
  camp.update([
    ...camps.map(
      (_, i) => [i === spot ? ONLY_HOME : `c${i}`, { spot: i, access: 0, exterior: YARDS }] as const,
    ),
    ...(spot < 0 ? [[ONLY_HOME, { spot, access: 0 }] as const] : []),
  ]);
  return { camp, place: camp.placeFor({ home: '', own: ONLY_HOME, barred: '', mates: '' }) };
};
const { camp, place } = full(0);
const home = camp.home(ONLY_HOME);
if (!home) throw new Error('집이 없다');

type Place = typeof place;
const go = (hero: Hero, x: number, z: number, there: (hero: Hero) => boolean, on: Place): Hero => {
  let now = hero;
  for (let i = 0; i < 3000 && !there(now); i++) now = walk(now, { x, z, slow: false }, 1 / 60, on);
  expect(there(now), `${now.x}, ${now.z}`).toBe(true);
  return now;
};

test('시장 어귀의 사람은 모두 설 수 있는 자리에 서고, 문 앞은 비어 있다', () => {
  for (const { x, z } of CAST) expect(free(place.street, x, z), `${x}, ${z}`).toBe(true);
  expect(free(place.street, home.door.x, home.door.outside)).toBe(true);
});

test('집 앞에서 골목 깊은 곳까지 걸어 들어갔다가 집으로 돌아온다', () => {
  let hero = standing(CAST[0].x, CAST[0].z, 0);
  hero = go(hero, 1, 0, ({ x }) => x > 3.95, place);
  hero = go(hero, 0, -1, ({ z }) => z < -13, place);
  hero = go(hero, 0, 1, ({ z }) => z > 1.4, place);
  hero = go(hero, -1, 0, ({ x }) => x < home.door.x, place);
  go(hero, 0, -1, ({ within }) => within === 1, place);
});

test.each([...camps.map((x, spot) => [spot, x] as const), [-1, lot] as const])(
  '차가 모두 서 있어도 시작한 곳에서 %i번 자리의 문까지 걸어 들어간다',
  (spot) => {
    const { camp, place } = full(spot);
    const door = camp.home(ONLY_HOME)?.door;
    if (!door) throw new Error('문이 없다');
    let hero = standing(MARKET.start.x, MARKET.start.z, 0);
    // 차양 기둥 앞으로 나와 길을 따라간다
    hero = go(hero, 0, 1, ({ z }) => z > 2.5, place);
    const way = Math.sign(door.x - hero.x);
    hero = go(hero, way, 0, ({ x }) => (door.x - x) * way < 0.05, place);
    hero = go(hero, 0, -1, ({ within }) => within === 1, place);
    expect(hero.home).toBe(ONLY_HOME);
  },
);

test('차들은 서로도, 길에 놓인 것과도 겹치지 않는다', () => {
  const sorted = [...camps, lot].sort((a, b) => a - b);
  sorted.slice(1).forEach((x, i) => {
    expect(x - (sorted[i] ?? 0)).toBeGreaterThan(9.25 + 1);
  });
  // 난간과 뒤 건물은 차 뒤에 있다. 차가 선 곳에 다른 것이 있으면 안 된다
  for (const x of camps)
    for (const b of STREET.blocks)
      expect(b.right <= x - 4.5 || b.left >= x + 4.75 || b.front <= -3, `${x}: ${JSON.stringify(b)}`).toBe(
        true,
      );
});

test('자리마다 나눔 상자 앞에 설 수 있고, 기대는 자리나 주차장에서는 손이 닿지 않는다', () => {
  camps.forEach((x, spot) => {
    const { left, right, front } = boxBlock(x);
    const at = { x: (left + right) / 2, z: front + 0.3 };
    expect(free(place.street, at.x, at.z), `${spot}`).toBe(true);
    expect(camp.boxNear(at)).toBe(spot ? `c${spot}` : ONLY_HOME);
  });
  for (const { rest, from } of camp.perches(''))
    if (rest === 'lean') expect(camp.boxNear(from)).toBeUndefined();
  const { left, front } = boxBlock(lot);
  expect(full(-1).camp.boxNear({ x: left + 0.4, z: front + 0.3 })).toBeUndefined();
});
