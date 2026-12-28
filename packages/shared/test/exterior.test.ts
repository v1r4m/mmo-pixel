import { expect, test } from 'vitest';
import {
  BARE,
  Camp,
  EXTERIOR_COUNTS,
  exteriorCode,
  exteriorFrom,
  FIRST_EXTERIORS,
  free,
  isExterior,
} from '../src/index.ts';

test('바깥 꾸밈은 한 줄로 적었다가 그대로 되돌린다', () => {
  for (const exterior of [BARE, ...FIRST_EXTERIORS]) {
    expect(isExterior(exterior)).toBe(true);
    expect(exteriorFrom(exteriorCode(exterior))).toEqual(exterior);
  }
});

test('없는 것과 모자라거나 넘치는 것은 받지 않는다', () => {
  for (const wrong of [
    null,
    {},
    { ...BARE, roof: [0, 0, 0, 0] },
    { ...BARE, roof: [0, 0, 0, 0, 12] },
    { ...BARE, awning: 6 },
    { ...BARE, awning: undefined },
    { ...BARE, yard: [0, -1] },
    { ...BARE, yard: [0, 0.5] },
    { ...BARE, yard: 'ab' },
    { ...BARE, lights: '1' },
  ])
    expect(isExterior(wrong), JSON.stringify(wrong)).toBe(false);
  const code = exteriorCode(BARE);
  for (const wrong of ['', `${code}.0`, code.slice(2), code.replace('7', 'x'), code.replace('7', '99')])
    expect(exteriorFrom(wrong), wrong).toBeUndefined();
  expect(EXTERIOR_COUNTS).toHaveLength(9);
});

test('내놓은 의자는 길을 막고, 접은 어닝은 기둥이 없다. 문 앞은 늘 빈다', () => {
  const site = {
    street: { bounds: { left: -20, right: 20, back: -10, front: 5 }, blocks: [] },
    ...{ camps: [0], lot: 15 },
  };
  const camp = new Camp(site);
  const stand = (exterior: string) => {
    camp.update([['a', { spot: 0, access: 0, exterior }]]);
    const door = camp.home('a')?.door;
    expect(door && free(camp.street, door.x, door.outside)).toBe(true);
    // 뒤쪽 창 밑, 어닝 밑, 기둥
    return [free(camp.street, -3, 0.6), free(camp.street, -0.8, 0.6), free(camp.street, -1.81, 1.2)];
  };
  expect(stand('0.0.0.0.0.1.0.0.0')).toEqual([true, true, false]);
  expect(stand('0.0.0.0.0.0.0.0.0')).toEqual([true, true, true]);
  expect(stand('0.0.0.0.0.1.1.0.0')).toEqual([false, true, false]);
  expect(stand('0.0.0.0.0.1.0.5.0')).toEqual([true, false, false]);
});
