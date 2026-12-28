import type { TravelReply } from '@caravan/shared';
import { ROAD_ROOM } from '@caravan/shared';
import { expect, test } from 'vitest';
import { TravelModel } from '../src/ui/travelModel.ts';

const OUT = { home: '', within: 0, driving: false };
const IN = { home: 'c1', within: 1, driving: false };
const LEAVING = { to: 'neon-shallows', driver: '여우', left: 10_000 };

const opened = (own: string) => {
  const reply: TravelReply = { ok: true };
  const link = {
    zone: 'neon-shallows',
    own,
    trip: undefined as { to: string; ends: number } | undefined,
    reply: reply as TravelReply,
    travel: async () => link.reply,
    ready: async () => link.reply,
    stay: async () => link.reply,
    skip: async () => link.reply,
  };
  return { link, model: new TravelModel(() => link) };
};

test('목적지는 내 차의 운전석에 앉았을 때만 고른다', () => {
  const { model } = opened('c1');
  model.update(IN, 0);
  expect(model.shown.value).toBeUndefined();
  model.update({ ...IN, driving: true }, 0);
  expect(model.shown.value).toEqual({ at: 'wheel', places: [{ to: 'neon-shallows', here: true }] });
  model.update({ ...IN, home: 'c2', driving: true }, 0);
  expect(model.shown.value).toBeUndefined();
});

test('함께 탄 사람은 대답하거나 내린다', async () => {
  const { model } = opened('c2');
  model.heard(LEAVING, 1000);
  model.update(IN, 1500);
  expect(model.shown.value).toMatchObject({ at: 'leaving', left: 10, mine: false, ready: false });
  await model.ready();
  model.update(IN, 4000);
  expect(model.shown.value).toMatchObject({ left: 7, ready: true });
  model.update(OUT, 4100);
  model.update(IN, 4200);
  expect(model.shown.value).toBeUndefined();
});

test('까닭은 잠시 떴다가 사라지고, 주인은 그만둘 수 있다', async () => {
  const { link, model } = opened('c1');
  model.heard(LEAVING, performance.now());
  model.update(IN, performance.now());
  expect(model.shown.value).toMatchObject({ at: 'leaving', mine: true });
  link.reply = { ok: false, reason: 'fast' };
  await model.stay();
  model.update(IN, performance.now());
  expect(model.note.value).toBe('잠시 뒤에 다시 해 주세요');
  model.update(IN, performance.now() + 4000);
  expect(model.note.value).toBe('');
  model.heard(undefined, 0);
  model.update(IN, performance.now());
  expect(model.shown.value).toBeUndefined();
});

test('달리는 동안 남은 시간을 보이고, 닿으면 그 지역을 한 번 알린다', () => {
  const { link, model } = opened('c1');
  expect(model.update(IN, 0)).toBeUndefined();
  link.zone = ROAD_ROOM;
  link.trip = { to: 'neon-shallows', ends: 75_000 };
  expect(model.update(IN, 10_500)).toBeUndefined();
  expect(model.shown.value).toEqual({ at: 'road', to: 'neon-shallows', left: 65, mine: true });
  link.zone = 'neon-shallows';
  link.trip = undefined;
  expect(model.update(IN, 11_000)).toBe('물네온 거리');
  expect(model.update(IN, 11_016)).toBeUndefined();
});
