import { expect, test } from 'vitest';
import { parseParams } from '../src/engine/params.ts';

test('기본값', () => {
  expect(parseParams('')).toEqual({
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
    camps: 1,
    alone: false,
  });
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
