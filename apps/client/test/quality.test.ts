import { expect, test } from 'vitest';
import { TierPicker } from '../src/engine/quality.ts';

const run = (picker: TierPicker, ms: number, frames: number): number => {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (picker.push(ms)) changes++;
  return changes;
};

test('빠르면 그대로, 느리면 한 단계씩 낮춘다', () => {
  const picker = new TierPicker();
  expect(run(picker, 16.7, 2000)).toBe(0);
  expect(run(picker, 33, 200)).toBe(1);
  expect(picker.tier).toBe('mid');
  expect(run(picker, 33, 200)).toBe(1);
  expect(picker.tier).toBe('low');
  expect(run(picker, 80, 2000)).toBe(0);
});

test('가끔 끊기거나 창이 가려진 것으로는 낮추지 않는다', () => {
  const picker = new TierPicker();
  for (let i = 0; i < 2000; i++) expect(picker.push(i % 10 === 0 ? 60 : 16.7)).toBe(false);
  expect(run(picker, 1000, 2000)).toBe(0);
});
