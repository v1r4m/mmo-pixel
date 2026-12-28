import { expect, test } from 'vitest';
import { applyGrade, bakeLut, blendGrade, GRADES, LUT_SIZE } from '../src/world/grade.ts';

test.each(Object.entries(GRADES))('%s: 완전한 검정이 없고 밝은 순서가 뒤집히지 않는다', (_, grade) => {
  const luma = ([r, g, b]: number[]): number => (r ?? 0) * 0.3 + (g ?? 0) * 0.59 + (b ?? 0) * 0.11;
  expect(luma(applyGrade([0, 0, 0], grade))).toBeGreaterThan(0.04);
  let last = -1;
  for (let i = 0; i <= 64; i++) {
    const now = luma(applyGrade([i / 64, i / 64, i / 64], grade));
    expect(now).toBeGreaterThan(last);
    last = now;
  }
});

test('섞은 보정은 두 끝에서 원래 값과 같다', () => {
  const { night, dusk } = GRADES;
  expect(blendGrade(night, dusk, 0).shade.getHex()).toBe(night.shade.getHex());
  expect(blendGrade(night, dusk, 1).contrast).toBeCloseTo(dusk.contrast);
});

test('표는 r이 가장 빨리 돈다', () => {
  const lut = bakeLut(GRADES.day);
  expect(lut).toHaveLength(LUT_SIZE ** 3 * 4);
  const red = (LUT_SIZE - 1) * 4;
  expect(lut[red]).toBeGreaterThan(200);
  expect(lut[red + 2]).toBeLessThan(60);
});
