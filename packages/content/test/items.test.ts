import { FURNITURE } from '@caravan/shared';
import { expect, test } from 'vitest';
import { ITEM_IDS, ITEMS } from '../src/index.ts';

test('가구마다 아이템이 있고 이름이 겹치지 않는다', () => {
  expect([...ITEM_IDS].sort()).toEqual(Object.keys(FURNITURE).sort());
  expect(new Set(Object.values(ITEMS).map(({ name }) => name)).size).toBe(ITEM_IDS.length);
});
