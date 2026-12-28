import { expect, test } from 'vitest';
import { clean, mask, Pace } from '../src/systems/chat.ts';

const tidy = (text: string): string | undefined => {
  const tidied = clean(text);
  return tidied && mask(tidied);
};

test('욕을 가리고, 비슷하게 생긴 멀쩡한 말은 그대로 둔다', () => {
  expect(tidy('야 씨발 뭐야')).toBe('야 ** 뭐야');
  expect(tidy('씨1발')).toBe('***');
  expect(tidy('시이발 시.발 시발')).toBe('시이발 *** **');
  expect(tidy('FuCk you, f.u.c.k')).toBe('**** you, *******');
  expect(tidy('씨씨발발')).toBe('****');
  for (const fine of [
    '다시 발견했다',
    '시발점에서 만나',
    '병신년에 태어났다',
    'Scunthorpe',
    '비가 그쳤네 :)',
    '국수 2개',
  ])
    expect(tidy(fine)).toBe(fine);
});

test('보이지 않는 글자를 지우고, 빈 글과 긴 글은 받지 않는다', () => {
  expect(tidy('  안녕\n\n하세요\t ')).toBe('안녕 하세요');
  expect(tidy('씨\u200b발')).toBe('**');
  expect(tidy('\u202e거꾸로')).toBe('거꾸로');
  expect(tidy(`a${'\u0301'.repeat(50)}`)?.length).toBeLessThan(4);
  // 풀어 쓴 한글도 한 글자로 센다
  expect(tidy('각'.repeat(200).normalize('NFD'))).toBe('각'.repeat(200));
  for (const empty of ['', '   ', '\u200b\u3164', '가'.repeat(201)]) expect(tidy(empty)).toBeUndefined();
});

test('5초에 5번까지. 거절당해도 기다림이 늘지 않는다', () => {
  const pace = new Pace(5, 5000);
  const taken = Array.from({ length: 200 }, (_, i) => i * 100).filter((now) => pace.take(now));
  for (const from of taken)
    expect(taken.filter((at) => at >= from && at < from + 5000).length).toBeLessThanOrEqual(5);
  expect(taken).toHaveLength(20);
});
