import { FIRST_PAINTS, PLAIN } from '@caravan/shared';
import { expect, test } from 'vitest';
import { picked, picksOf, stepped } from '../src/ui/paint.tsx';

test('칠하는 판에서 한 자리씩 고르고, 화살표는 줄의 끝에서 멈춘다', () => {
  const paint = FIRST_PAINTS[1] ?? PLAIN;
  expect(picksOf(picked(paint, 4, 3))).toEqual([...picksOf(paint).slice(0, 4), 3]);
  expect(picked(paint, 0, 99)).toBe(paint);
  expect(stepped(0, 'ArrowLeft')).toBe(0);
  expect(stepped(11, 'ArrowRight')).toBe(11);
  expect(stepped(2, 'ArrowDown')).toBe(8);
  expect(stepped(8, 'ArrowDown')).toBe(8);
  expect(stepped(8, 'ArrowUp')).toBe(2);
});
