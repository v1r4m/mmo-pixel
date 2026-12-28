import { expect, test } from 'vitest';
import { FIRST_PAINTS, isPaint, PAINT_SIZES, PLAIN, paintCode, paintFrom } from '../src/index.ts';

test('칠은 한 줄로 적었다가 그대로 되돌린다', () => {
  for (const paint of FIRST_PAINTS) {
    expect(isPaint(paint)).toBe(true);
    expect(paintFrom(paintCode(paint))).toEqual(paint);
  }
  expect(paintCode(PLAIN)).toBe('0.1.2.1.0');
});

test('없는 색과 데칼, 모자라거나 넘치는 칠은 받지 않는다', () => {
  const [colors, decals] = [PLAIN.colors, PLAIN.decals];
  for (const wrong of [
    null,
    {},
    { colors },
    { colors: [0, 1], decals },
    { colors: [0, 1, PAINT_SIZES.colors], decals },
    { colors: [0, 1, -1], decals },
    { colors: [0, 1, 0.5], decals },
    { colors: ['0', 1, 2], decals },
    { colors, decals: [0, PAINT_SIZES.decals] },
    { colors, decals: [0, 0, 0] },
  ])
    expect(isPaint(wrong), JSON.stringify(wrong)).toBe(false);
  for (const code of ['', '0.1.2.1', '0.1.2.1.0.0', '0.1..1.0', '0.1.x.1.0', '0.1.99.1.0'])
    expect(paintFrom(code), code).toBeUndefined();
});
