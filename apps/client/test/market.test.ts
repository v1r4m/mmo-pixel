import { MARKET } from '@caravan/content';
import { FIRST_HOME, floorplan, ONLY_HOME } from '@caravan/shared';
import { expect, test } from 'vitest';
import { free, standing, walk } from '../src/entities/hero.ts';
import { CAST } from '../src/scenes/market.ts';

const { lot, street: STREET } = MARKET;
const home = { id: ONLY_HOME, ...floorplan(FIRST_HOME, lot) };
const place = { street: STREET, homes: [home] };

test('시장 어귀의 사람은 모두 설 수 있는 자리에 서고, 문 앞은 비어 있다', () => {
  for (const { x, z } of CAST) expect(free(STREET, x, z), `${x}, ${z}`).toBe(true);
  expect(free(STREET, home.door.x, home.door.outside)).toBe(true);
});

test('집 앞에서 골목 깊은 곳까지 걸어 들어갔다가 집으로 돌아온다', () => {
  let hero = standing(CAST[0].x, CAST[0].z, 0);
  const go = (x: number, z: number, there: () => boolean): void => {
    for (let i = 0; i < 1200 && !there(); i++) hero = walk(hero, { x, z, slow: false }, 1 / 60, place);
    expect(there()).toBe(true);
  };
  go(1, 0, () => hero.x > 3.95);
  go(0, -1, () => hero.z < -13);
  go(0, 1, () => hero.z > 1.4);
  go(-1, 0, () => hero.x < home.door.x);
  go(0, -1, () => hero.within === 1);
});
