import { CAMPER, FIRST_HOME, floorplan, perchesIn, TEXELS_PER_METER } from '@caravan/shared';
import { expect, test } from 'vitest';
import { rowsOf, whyNot } from '../src/ui/guide.tsx';
import { boxMark, doorMark, nearness, seatMarks } from '../src/ui/markers.ts';

const perches = perchesIn(FIRST_HOME, 0);

test('물건마다 화살표는 하나고, 자리가 다 차면 사라진다', () => {
  const marks = seatMarks(perches, []);
  const things = new Set(perches.map(({ reach }) => JSON.stringify(reach)));
  expect(marks.length).toBe(things.size);
  expect(marks.length).toBeLessThan(perches.length);
  expect(new Set(marks.map(({ key }) => key)).size).toBe(marks.length);
  const [first] = perches;
  if (!first) throw new Error('자리가 없다');
  const same = perches.filter(({ reach }) => JSON.stringify(reach) === JSON.stringify(first.reach));
  // 한 자리만 차면 남고, 모두 차면 없다
  if (same.length > 1) expect(seatMarks(perches, [first]).length).toBe(marks.length);
  expect(seatMarks(perches, same).length).toBe(marks.length - 1);
});

test('화살표는 가까울수록 또렷하고 먼 것은 보이지 않는다', () => {
  const at = { x: 0, z: 0 };
  expect(nearness(at, { x: 1, z: 1 })).toBe(1);
  expect(nearness(at, { x: 5.5, z: 0 })).toBeGreaterThan(0);
  expect(nearness(at, { x: 5.5, z: 0 })).toBeLessThan(1);
  expect(nearness({ ...at, minor: true }, { x: 3, z: 0 })).toBe(0);
  expect(nearness(at, { x: 0, z: 9 })).toBe(0);
});

test('나눔 상자의 화살표는 그 차의 상자 위에 뜬다', () => {
  const door = floorplan([], 20).door.x;
  const { x, w } = CAMPER.box;
  expect(boxMark('a', door).x).toBeCloseTo(20 + (x + w / 2 - CAMPER.size[0] / 2) / TEXELS_PER_METER);
  expect(doorMark('a', door).x).toBe(door);
});

test('조작 안내는 지금 할 수 있는 것을 알려 준다', () => {
  const usable = (...at: Parameters<typeof rowsOf>): string[] =>
    rowsOf(...at).flatMap(([key, , on]) => (on ? [key] : []));
  expect(usable({ online: true, decor: 'inside' })).toContain('G');
  expect(usable({ online: true, decor: undefined })).not.toContain('G');
  expect(usable({ online: false, decor: undefined })).toEqual(['WASD', 'Shift', 'E', 'P']);
  expect(whyNot(false)).toContain('서버');
  expect(whyNot(true)).toContain('내 차');
});
