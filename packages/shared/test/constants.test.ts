import { expect, test } from 'vitest';
import { TEXELS_PER_METER, TICK_RATE } from '../src/index.ts';

test('한 틱은 정수 밀리초다', () => {
  expect(1000 % TICK_RATE).toBe(0);
});

test('가구 격자 0.25m는 정수 텍셀이다', () => {
  expect(TEXELS_PER_METER * 0.25).toBe(8);
});
