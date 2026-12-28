import { CAMPER, EXTERIOR_SIZES } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Hung } from '../src/world/yard.ts';
import { luggage, PILES, SETS, STRANDS, shades, strand, washed, yard } from '../src/world/yard.ts';

const M = 1 / 32;
/** 도형의 폭, 텍셀. 차의 왼쪽 끝에서 잰다 */
const wide = (geometry: ReturnType<typeof yard>): [number, number] => {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox ?? {};
  return [(min?.x ?? 0) / M + CAMPER.size[0] / 2, (max?.x ?? 0) / M + CAMPER.size[0] / 2];
};

test('고를 수 있는 번호마다 그림이 있다', () => {
  expect([PILES.length, SETS.length, STRANDS.length]).toEqual([
    EXTERIOR_SIZES.roof,
    EXTERIOR_SIZES.yard,
    EXTERIOR_SIZES.lights,
  ]);
});

test('짐은 저마다의 자리와 지붕을 넘지 않는다', () => {
  for (let pile = 1; pile < PILES.length; pile++) {
    const [from] = wide(luggage([pile, 0, 0, 0, 0]));
    const [, to] = wide(luggage([0, 0, 0, 0, pile]));
    expect(from, `${pile}`).toBeGreaterThanOrEqual(CAMPER.roof[0]);
    // 굴뚝 앞까지
    expect(to, `${pile}`).toBeLessThanOrEqual(232);
    const [l, r] = wide(luggage([0, 0, pile, 0, 0]));
    expect(r - l, `${pile}`).toBeLessThanOrEqual(42);
  }
});

test('마당의 물건은 길을 막는 네모 안에 있다', () => {
  for (let set = 1; set < SETS.length; set++)
    CAMPER.yard.at.forEach((at, i) => {
      const geometry = yard(i ? [0, set] : [set, 0]);
      const [l, r] = wide(geometry);
      expect(l, `${set}`).toBeGreaterThanOrEqual(at);
      expect(r, `${set}`).toBeLessThanOrEqual(at + CAMPER.yard.w);
      expect(geometry.boundingBox?.min.z, `${set}`).toBeGreaterThanOrEqual(CAMPER.yard.back - 1e-6);
      expect(geometry.boundingBox?.max.z, `${set}`).toBeLessThanOrEqual(CAMPER.yard.front + 1e-6);
    });
});

test('나눔 상자는 길을 막는 네모 안에 있고, 없는 차에는 그리지 않는다', () => {
  const { x, w, back, front } = CAMPER.box;
  expect(yard([0, 0]).getAttribute('position').count).toBe(0);
  for (const full of [true, false]) {
    const geometry = yard([0, 0], full);
    expect(wide(geometry)).toEqual([x, x + w]);
    expect(geometry.boundingBox?.min.z).toBeCloseTo(back);
    expect(geometry.boundingBox?.max.z).toBeCloseTo(front);
  }
  // 옆의 마당과 어닝 기둥에 닿지 않는다
  expect(x).toBeGreaterThan(CAMPER.awning.x + CAMPER.awning.w);
});

test('전구는 어닝을 폈든 접었든 차의 끝을 넘지 않는다', () => {
  expect(strand(0, true).getAttribute('position').count).toBe(0);
  for (let lights = 1; lights < STRANDS.length; lights++)
    for (const open of [true, false]) {
      const [l, r] = wide(strand(lights, open));
      expect(l).toBeGreaterThan(0);
      expect(r).toBeLessThan(CAMPER.size[0]);
    }
});

test('큰 종이등은 문의 둥근 창을 가리지 않는다', () => {
  const lamps = STRANDS.findIndex((kind) => kind?.hang.includes('lampTeal'));
  for (const open of [true, false]) {
    const hung: Hung[] = [];
    strand(lamps, open, hung);
    expect(hung.length).toBeGreaterThan(4);
    for (const { x } of hung) expect(x <= 151 || x >= 181, `${x}`).toBe(true);
  }
});

test('등은 제 색으로 둘레만 물들인다', () => {
  const lit = washed([{ x: 40, y: 40, z: 0, what: 'lampTeal' }], 80, 80);
  const at = (u: number, v: number) => [...lit.slice(((79 - v) * 80 + u) * 4, ((79 - v) * 80 + u) * 4 + 3)];
  const [r = 0, g = 0, b = 0] = at(40, 40);
  expect(g).toBeGreaterThan(r * 2);
  expect(b).toBeGreaterThan(r * 2);
  expect(at(5, 40)).toEqual([0, 0, 0]);
});

test('그늘은 놓은 자리에만 진다', () => {
  expect(shades([0, 0]).getAttribute('position').count).toBe(0);
  const [l, r] = wide(shades([0, 1]));
  expect(l).toBeGreaterThanOrEqual(CAMPER.yard.at[1] - 2);
  expect(r).toBeLessThanOrEqual(CAMPER.yard.at[1] + CAMPER.yard.w + 2);
});
