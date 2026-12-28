import { BARE, FIRST_HOME, PLAIN } from '@caravan/shared';
import { expect, test } from 'vitest';
import { parseParams } from '../src/engine/params.ts';

test('기본값', () => {
  expect(parseParams('')).toEqual({
    layout: FIRST_HOME,
    paint: PLAIN,
    exterior: BARE,
    scene: 'studio',
    seed: 1,
    hour: 22,
    weather: 'clear',
    frozenAt: null,
    view: 'final',
    forceWebGL: false,
    quality: 'auto',
    focus: {},
    hero: null,
    inside: 0,
    crowd: 0,
    lodgers: 0,
    camps: 1,
    riding: false,
    alone: false,
  });
  // 달리는 차는 혼자 보는 견본이고 실내에서 시작한다
  expect(parseParams('?riding')).toMatchObject({ riding: true, alone: true, inside: 1 });
});

test('조건을 읽는다', () => {
  expect(
    parseParams('?scene=texel&seed=5&hour=0&weather=rain&t=0&view=light&webgl2&quality=low&x=-1.5'),
  ).toMatchObject({
    scene: 'texel',
    seed: 5,
    hour: 0,
    weather: 'rain',
    frozenAt: 0,
    view: 'light',
    forceWebGL: true,
    quality: 'low',
    focus: { x: -1.5 },
  });
});

test.each([
  '?view=lihgt',
  '?quality=max',
  '?hour=24',
  '?hour=noon',
  '?t=',
  '?weather=snow',
  '?hero=1,2',
  '?hero=1,2,0,fly',
  '?inside=2',
])('틀린 값은 거절한다: %s', (q) => {
  expect(() => parseParams(q)).toThrow();
});

test('주소에 적은 배치를 읽고, 놓을 수 없는 배치는 거절한다', () => {
  expect(parseParams('?layout=1.bed.0.0.1').layout).toEqual([
    { id: 1, kind: 'bed', column: 0, row: 0, turn: 1 },
  ]);
  expect(parseParams('').layout.length).toBeGreaterThan(1);
  for (const code of ['1.bed.26.0.0', '1.throne.0.0.0', '1.tea.3.3.0'])
    expect(() => parseParams(`?layout=${code}`), code).toThrow('layout');
});

test('칠할 수 없는 값은 알린다', () => {
  expect(parseParams('?paint=6.7.10.5.4').paint).toEqual({ colors: [6, 7, 10], decals: [5, 4] });
  for (const code of ['', '0.1.2', '0.1.99.0.0'])
    expect(() => parseParams(`?paint=${code}`)).toThrow('paint');
});

test('없는 바깥 꾸밈은 알린다', () => {
  expect(parseParams('?exterior=1.2.3.4.5.0.5.4.3').exterior).toEqual({
    ...{ roof: [1, 2, 3, 4, 5], awning: 0 },
    ...{ yard: [5, 4], lights: 3 },
  });
  for (const code of ['', '1.2.3', '1.2.3.4.5.9.5.4.3'])
    expect(() => parseParams(`?exterior=${code}`)).toThrow('exterior');
});
