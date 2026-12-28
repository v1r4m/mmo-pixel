import { CAMP_LAND } from '@caravan/content';
import type { Camper } from '@caravan/shared';
import { BARE, LOT, PLAIN } from '@caravan/shared';
import { expect, test } from 'vitest';
import { Campground, TIDY } from '../src/systems/campground.ts';

const SPOTS = CAMP_LAND.camps.length;
const made = (count: number) => {
  const state = new Map<string, Camper>();
  const camp = new Campground(CAMP_LAND, state);
  const keys = Array.from({ length: count }, (_, i) =>
    camp.arrive({
      id: `p${i}`,
      camperId: `v${i}`,
      name: `사람 ${i}`,
      access: 'solo',
      layout: [],
      paint: PLAIN,
      exterior: BARE,
    }),
  );
  const spotOf = (i: number): number | undefined => state.get(keys[i] ?? '')?.spot;
  return { camp, state, keys, spotOf };
};
const nobody = () => false;

test('열두 대까지 저마다 다른 자리에 서고, 그다음은 주차장이다', () => {
  const { state } = made(SPOTS + 3);
  const spots = [...state.values()].map(({ spot }) => spot);
  expect(new Set(spots.slice(0, SPOTS)).size).toBe(SPOTS);
  expect(spots.slice(SPOTS)).toEqual([LOT, LOT, LOT]);
});

test('주인이 떠나고 5분 뒤에 치운다. 그 전에 돌아오면 서 있던 차다', () => {
  const { camp, keys } = made(2);
  camp.leave('p0', 1000);
  camp.leave('p0', 9000); // 두 번 알려도 처음부터 센다
  expect(camp.overdue(1000 + TIDY - 1)).toEqual([]);
  expect(camp.overdue(1000 + TIDY)).toEqual([keys[0]]);
  expect(
    camp.arrive({
      id: 'p0',
      camperId: 'v0',
      name: '사람 0',
      access: 'solo',
      layout: [],
      paint: PLAIN,
      exterior: BARE,
    }),
  ).toBe(keys[0]);
  expect(camp.overdue(1000 + TIDY)).toEqual([]);
});

test('자리가 나면 먼저 온 차부터 옮기되, 사람이 탄 차와 주인이 떠난 차는 건너뛴다', () => {
  const { camp, keys, spotOf } = made(SPOTS + 4);
  expect(camp.promote(nobody)).toBe(false);
  camp.leave(`p${SPOTS}`, 0);
  camp.remove(keys[3] as string);
  expect(camp.promote((key) => key === keys[SPOTS + 1])).toBe(true);
  expect([SPOTS, SPOTS + 1, SPOTS + 2, SPOTS + 3].map(spotOf)).toEqual([LOT, LOT, 3, LOT]);
});

test('혼자는 주인만, 일행은 일행까지, 누구나는 모두 들어온다. 주차장의 차는 주인만 들어간다', () => {
  const { camp, keys } = made(SPOTS + 1);
  const [mine, parked] = [keys[0] as string, keys[SPOTS] as string];
  const opens = (own: string, barred = '', mates = '') =>
    camp.placeFor({ home: '', own, barred, mates }).homes?.map(({ id }) => id) ?? [];
  const other = keys[1] as string;
  for (const access of ['solo', 'party'] as const) {
    camp.setAccess(mine, access);
    expect(opens(other)).toEqual([other]);
    // 주차장의 차에는 일행도 들어가지 못한다
    camp.setAccess(parked, access);
    const both = [other, ...(access === 'party' ? [mine] : [])].sort();
    expect(opens(other, '', `${parked} ${mine}`).sort()).toEqual(both);
    expect(opens(other, mine, mine)).toEqual([other]);
  }
  camp.setAccess(mine, 'anyone');
  camp.setAccess(parked, 'anyone');
  expect(opens(other).sort()).toEqual([mine, other].sort());
  expect(opens(parked)).toContain(parked);

  camp.bar(mine, 'p1');
  expect(camp.barredFrom('p1')).toBe(mine);
  expect(opens(other, camp.barredFrom('p1'))).toEqual([other]);
  // 들어가 있던 차에서는 권한이 없어져도 나올 수 있다
  expect(
    camp.placeFor({ home: mine, own: other, barred: mine, mates: '' }).homes?.map(({ id }) => id),
  ).toContain(mine);
  camp.setAccess(mine, 'anyone');
  expect(camp.barredFrom('p1')).toBe('');
});
