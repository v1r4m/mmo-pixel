import { expect, test } from 'vitest';
import { computeLens } from '../src/engine/lens.ts';
import { droneAt } from '../src/world/drone.ts';
import { CITY, drift } from '../src/world/skyline.ts';

const ROUTE = { at: { x: 2, y: 5, z: -3 }, reach: 14, speed: 2.8, rest: 5 };

test('드론은 화면 밖에서 들어와 밖으로 나가고, 쉬었다가 같은 길을 되풀이한다', () => {
  expect(droneAt(0, ROUTE)?.x).toBeCloseTo(-12);
  expect(droneAt(9.999, ROUTE)?.x).toBeCloseTo(16, 1);
  expect(droneAt(12, ROUTE)).toBeNull();
  const [a, b] = [droneAt(3, ROUTE), droneAt(18, ROUTE)];
  expect(a?.x).toBeCloseTo(b?.x ?? 0);
  expect(a?.y).toBeCloseTo(b?.y ?? 0);
});

test('원경은 먼 겹일수록 카메라를 더 따라오고, 텍셀 단위로만 움직인다', () => {
  const moved = CITY.map(({ parallax }) => drift(10, parallax));
  expect(moved).toEqual([...moved].sort((a, b) => a - b));
  expect(new Set(moved).size).toBe(CITY.length);
  for (const m of moved) expect((m * 16) % 1).toBe(0);
});

test('안개는 먼 겹일수록 짙다', () => {
  const haze = CITY.map((layer) => layer.haze);
  expect(haze).toEqual([...haze].sort((a, b) => a - b));
});

test('내려보는 각을 낮춰도 초점의 자리와 배율은 그대로다', () => {
  const [low, usual] = [10, 20].map((pitch) => computeLens(1920, 1080, { x: 1, y: 2, z: 3 }, 0, pitch));
  expect(low?.scale).toBe(usual?.scale);
  expect(low?.center).toEqual(usual?.center);
  expect(low?.position.y).toBeLessThan(usual?.position.y ?? 0);
  expect(low?.position.z).toBe(usual?.position.z);
});
