import { expect, test } from 'vitest';
import { ZONE_IDS } from '../src/index.ts';

test('지역 id는 겹치지 않는다', () => {
  expect(new Set(ZONE_IDS).size).toBe(ZONE_IDS.length);
});
