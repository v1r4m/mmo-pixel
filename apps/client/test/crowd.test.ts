import { isLook } from '@caravan/shared';
import { expect, test } from 'vitest';
import { Crowd, strangers } from '../src/entities/crowd.ts';
import type { Ground } from '../src/entities/hero.ts';
import { free } from '../src/entities/hero.ts';
import type { LookBank } from '../src/looks/bank.ts';
import { cutOf } from '../src/looks/sheet.ts';

const ground: Ground = {
  bounds: { left: -8, right: 8, back: -3, front: 4 },
  blocks: [{ left: -2, right: 2, back: -1, front: 1 }],
};
const bank = {
  wear: () => ({ worn: { layer: 0, row: 0 }, ready: Promise.resolve() }),
} as unknown as LookBank;

test('마흔 명의 재단이 모두 다르고 서버가 받는 외형이다', () => {
  const looks = strangers(40, 1);
  expect(new Set(looks.map(cutOf)).size).toBe(40);
  expect(looks.every(isLook)).toBe(true);
  expect(strangers(40, 1)).toEqual(looks);
});

test('걷는 사람은 언제나 설 수 있는 자리에 있다', () => {
  const crowd = new Crowd(bank, strangers(40, 2), ground, 2);
  for (let t = 0; t < 20; t += 0.25) {
    crowd.update(t);
    for (const { x, z } of crowd.people) expect(free(ground, x, z)).toBe(true);
  }
});

test('같은 시각이면 같은 자리다', () => {
  const at = (...times: number[]) => {
    const crowd = new Crowd(bank, strangers(8, 3), ground, 3);
    for (const t of times) crowd.update(t);
    return crowd.people.map(({ x, z, phase, heading }) => [x, z, phase, heading]);
  };
  expect(at(1, 9, 5)).toEqual(at(5));
});
