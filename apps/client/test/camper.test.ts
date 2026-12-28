import { CAMPER, insideCamper, loadAt } from '@caravan/shared';
import { expect, test } from 'vitest';

test('실내 7.0 × 3.0m가 차체 안에 들어간다', () => {
  const xs = CAMPER.profile.map(([x]) => x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(7 * 32);
  expect(CAMPER.depth).toBeGreaterThanOrEqual(3 * 32);
});

test('문은 인물보다 높고, 창과 문은 차체 안에 있으며 서로 겹치지 않는다', () => {
  expect(CAMPER.door.h).toBeGreaterThan(56);
  const holes = [CAMPER.door, ...Object.values(CAMPER.windows)];
  for (const { x, y, w, h } of holes) {
    for (const [u, v] of [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ] as const)
      expect(insideCamper(u, v)).toBe(true);
  }
  holes.forEach((a, i) => {
    for (const b of holes.slice(i + 1))
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });
});

test('짐은 그림 안에서 나란히 놓인다', () => {
  expect(loadAt('crate')).toBe(0);
  expect(loadAt('bundle')).toBe(CAMPER.load.crate);
  expect(loadAt('dish') + CAMPER.load.dish).toBe(202);
  // 구운 그림은 이 차례로 놓인다. 옛 짐의 자리는 옮기지 않는다
  expect(loadAt('mats') + CAMPER.load.mats).toBe(346);
});
