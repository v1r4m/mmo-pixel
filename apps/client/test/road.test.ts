import { ROAD } from '@caravan/content';
import { TRIP } from '@caravan/shared';
import { expect, test } from 'vitest';
import { LAP, sections, travelled } from '../src/scenes/road.ts';

test('떠날 때는 천천히 붙고, 그 뒤로는 60번 그리는 화면에서 한 번에 5텍셀씩 간다', () => {
  expect(travelled(0)).toBe(0);
  for (let t = 0; t < 10; t += 0.1) expect(travelled(t + 0.1)).toBeGreaterThan(travelled(t));
  expect(travelled(4 + 1e-6) - travelled(4 - 1e-6)).toBeLessThan(1e-4);
  expect((travelled(20 + 1 / 60) - travelled(20)) * 32).toBeCloseTo(5, 6);
});

test('한 번 달리는 동안 지은 길이 끝나지 않는다', () => {
  expect(LAP).toBeGreaterThanOrEqual(travelled(TRIP / 1000));
  expect(ROAD.camps).toHaveLength(1);
});

test('같은 모양의 토막이 가까이 붙지 않고 고가는 드물다', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const kinds = sections(32, seed);
    expect(kinds).toHaveLength(32);
    kinds.forEach((kind, i) => {
      expect(kinds.slice(Math.max(0, i - 2), i)).not.toContain(kind);
      if (kind === 'overpass') expect(kinds.slice(Math.max(0, i - 9), i)).not.toContain(kind);
    });
    expect(sections(32, seed)).toEqual(kinds);
  }
});
