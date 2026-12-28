import { expect, test } from 'vitest';
import { createRng } from '../src/index.ts';

const take = (seed: number, n: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: n }, rng);
};

test('같은 시드는 같은 수열, 다른 시드는 다른 수열', () => {
  expect(take(7, 50)).toEqual(take(7, 50));
  expect(take(7, 50)).not.toEqual(take(8, 50));
});

test('0 이상 1 미만이고 한쪽으로 쏠리지 않는다', () => {
  const values = take(1, 10000);
  expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
  expect(values.reduce((a, b) => a + b) / values.length).toBeCloseTo(0.5, 1);
});
