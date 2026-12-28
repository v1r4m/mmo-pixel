import { MARKET } from '@caravan/content';
import { expect, test } from 'vitest';
import type { Doorway } from '../src/net/zone.ts';
import { clarity, plate } from '../src/ui/doorPlates.ts';
import { brightness, nearest, posts, SHELLS } from '../src/world/fleet.ts';

const sites = [...MARKET.camps, MARKET.lot].sort((a, b) => a - b);

test('문이 열리는 차는 가장 가까운 차이고, 두 차의 가운데에서는 등을 맡지 않는다', () => {
  expect(nearest([], 0)).toBeUndefined();
  expect(nearest([5], -40)).toEqual({ x: 5, share: 1 });
  expect(nearest([0, 11], 1)).toEqual({ x: 0, share: 1 });
  expect(nearest([0, 11], 10)).toEqual({ x: 11, share: 1 });
  // 바뀌는 순간의 양쪽이 이어진다
  expect(nearest([0, 11], 5.499)?.x).toBe(0);
  expect(nearest([0, 11], 5.501)?.x).toBe(11);
  for (const at of [5.499, 5.5, 5.501]) expect(nearest([0, 11], at)?.share).toBeLessThan(1e-5);
});

test('껍질은 화면 밖에서만 자리를 바꾸고, 보이는 차마다 껍질이 하나씩 있다', () => {
  // 21:9 화면에서 보이는 절반 폭과 차의 절반 길이
  const seen = 12.6 + 4.75;
  let before = posts(sites, SHELLS, -80);
  for (let at = -80; at <= 85; at += 0.05) {
    const now = posts(sites, SHELLS, at);
    for (const x of sites) if (Math.abs(x - at) < seen) expect(now, `${x} @${at}`).toContain(x);
    now.forEach((x, i) => {
      if (x === before[i]) return;
      for (const moved of [x, before[i]])
        expect(Math.abs((moved ?? 0) - at), `${moved} @${at}`).toBeGreaterThan(seen);
    });
    before = now;
  }
});

test('주인공 곁의 차가 가장 밝고, 멀어지면 끊김 없이 어두워진다', () => {
  expect(brightness(0)).toBe(1);
  expect(brightness(-5.5)).toBe(1);
  expect(brightness(11)).toBeCloseTo(0.35);
  for (let away = 0; away < 15; away += 0.05) {
    expect(brightness(-away)).toBe(brightness(away));
    const step = brightness(away) - brightness(away + 0.05);
    expect(step).toBeGreaterThanOrEqual(0);
    expect(step).toBeLessThan(0.02);
  }
});

test('문패는 가까운 차에만 걸리고, 내 차는 멀어도 보인다', () => {
  const door: Doorway = {
    key: 'c1',
    x: 10,
    owner: '달이',
    mine: false,
    opens: false,
    access: 0,
    parked: false,
  };
  expect(plate(door)).toEqual(['달이의 차', '잠겨 있어요']);
  expect(plate({ ...door, opens: true, access: 2 })).toEqual(['달이의 차', '열려 있어요']);
  expect(plate({ ...door, mine: true, opens: true, access: 2 })[1]).toContain('누구나');
  // 주차장의 차에는 손님이 올 수 없다
  expect(plate({ ...door, mine: true, opens: true, access: 2, parked: true })).toEqual([
    '내 차 (주차장)',
    '',
  ]);
  expect(clarity(door, 10)).toBe(1);
  expect(clarity(door, 0)).toBe(0);
  expect(clarity({ ...door, mine: true }, -80)).toBe(1);
});
