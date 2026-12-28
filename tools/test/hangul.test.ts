import { expect, test } from 'vitest';
import { syllable } from '../bake/kit/hangul.ts';

test('현대 한글 11172자 가운데 겹받침이 없는 글자는 모두 칸 안의 획이 된다', () => {
  const clusters = new Set([3, 5, 6, 9, 10, 11, 12, 13, 14, 15, 18]);
  const missing: string[] = [];
  for (let code = 0; code < 11172; code++) {
    if (clusters.has(code % 28)) continue;
    const char = String.fromCharCode(0xac00 + code);
    try {
      for (const [x, y] of syllable(char).flat()) {
        if (x < -0.01 || x > 1.01 || y < -0.01 || y > 1.01) missing.push(char);
      }
    } catch {
      missing.push(char);
    }
  }
  expect([...new Set(missing)].slice(0, 20)).toEqual([]);
});

test('한글이 아니면 거절한다', () => {
  expect(() => syllable('A')).toThrow();
});
