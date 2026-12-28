import { BARE, EXTERIOR_COUNTS, exteriorPicks, FIRST_PAINTS, PLAIN } from '@caravan/shared';
import { expect, test } from 'vitest';
import { PLACES, picked, picksOf, stepped, turned } from '../src/ui/outside.tsx';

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

test('바깥 꾸밈은 자리마다 있는 것만큼 이름이 있고, 끝을 지나면 처음으로 돌아온다', () => {
  expect(PLACES.map(([, names]) => names.length)).toEqual([...EXTERIOR_COUNTS]);
  EXTERIOR_COUNTS.forEach((count, place) => {
    let now = BARE;
    for (let i = 0; i < count; i++) now = turned(now, place, 1);
    expect(now).toEqual(BARE);
    const back = exteriorPicks(turned(BARE, place, -1));
    expect(back.filter((n, i) => n !== exteriorPicks(BARE)[i])).toHaveLength(1);
  });
});
