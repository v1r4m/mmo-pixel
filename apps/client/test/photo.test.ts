import { expect, test } from 'vitest';
import { computeLens, onScreen, texelScale } from '../src/engine/lens.ts';
import { standing } from '../src/entities/hero.ts';
import { facing } from '../src/looks/sheet.ts';
import { CLOSEST, PhotoModel, POSES, photoName } from '../src/ui/photoModel.ts';

const view = { focus: { x: 1, y: 3, z: 2 }, pitch: 10, near: 0 };
const hero = standing(1, 2, Math.PI / 2);
const street = { left: -80, right: 80 };
const opened = (): PhotoModel => {
  const model = new PhotoModel();
  model.toggle(true);
  return model;
};

test('꺼져 있으면 구도도 자세도 그대로다', () => {
  const model = new PhotoModel();
  model.strike(1);
  expect(model.framed(view, hero, 3, street)).toBe(view);
  expect(model.posed(hero)).toBe(hero);
});

test('구도는 정해진 곳까지만 옮기고 초점의 깊이는 바꾸지 않는다', () => {
  const model = opened();
  model.framed(view, hero, 3, street);
  for (let i = 0; i < 100; i++) model.steer({ x: 1, z: -1, fast: false }, 0.1);
  expect(model.framed(view, hero, 3, street).focus).toEqual({ x: 6, y: 6, z: 2 });
  // 집 안은 좁다
  expect(model.framed(view, { ...hero, within: 1 }, 3, street).focus).toEqual({ x: 3, y: 3.5, z: 2 });
  model.reset();
  expect(model.framed(view, hero, 3, street).focus).toEqual(view.focus);
});

test('길의 끝을 넘겨 보지 않는다', () => {
  const model = opened();
  const end = { left: -80, right: 2 };
  const right = { x: 1, z: 0, fast: false };
  for (let i = 0; i < 50; i++) {
    model.steer(right, 0.1);
    expect(model.framed(view, hero, 3, end).focus.x).toBeLessThanOrEqual(2);
  }
  model.steer({ ...right, x: -1 }, 0.1);
  expect(model.framed(view, hero, 3, end).focus.x).toBeCloseTo(1.75);
});

test('끌면 잡은 곳이 손을 따라온다', () => {
  const model = opened();
  model.drag(96, 96, 3);
  expect(model.framed(view, hero, 3, street).focus).toEqual({ x: 0, y: 4, z: 2 });
});

test('얼마나 다가가도 배율은 정수다', () => {
  const model = opened();
  model.closer(-1);
  expect(model.zoom.value).toBe(0);
  for (let i = 0; i < 9; i++) model.closer(1);
  expect(model.zoom.value).toBe(CLOSEST);
  for (const height of [360, 720, 1080, 2160])
    expect(computeLens(1920, height, view.focus, CLOSEST).scale).toBe(texelScale(height) + CLOSEST);
});

test('다가가도 인물은 화면의 같은 자리에 있다', () => {
  const model = opened();
  const feet = (): number[] => {
    const { focus } = model.framed(view, hero, 3, street);
    return onScreen(computeLens(1920, 1080, focus, model.zoom.value), hero).map(Math.round);
  };
  const before = feet();
  model.closer(CLOSEST);
  for (const [i, v] of feet().entries()) expect(Math.abs(v - (before[i] ?? 0))).toBeLessThanOrEqual(1);
});

test('자세와 방향을 고른다. 여덟 번 돌면 제자리다', () => {
  const model = opened();
  model.strike(1);
  expect(model.posed(hero)).toMatchObject({ clip: 'walk', heading: hero.heading });
  model.strike(-2);
  expect(model.posed(hero).clip).toBe(POSES.at(-1)?.clip);
  const seen = Array.from({ length: 8 }, () => {
    model.turn(1);
    const { view: row, mirror } = facing(model.posed(hero).heading);
    return `${row}${mirror}`;
  });
  expect(new Set(seen).size).toBe(8);
  const { view: row, mirror } = facing(hero.heading);
  expect(seen.at(-1)).toBe(`${row}${mirror}`);
  // 다시 켜면 처음부터다
  model.toggle(false);
  model.toggle(true);
  expect(model.posed(hero)).toMatchObject({ clip: 'idle', heading: hero.heading });
});

test('앉은 사람은 앉은 채로 찍는다', () => {
  const model = opened();
  const seated = { ...hero, clip: 'sit' as const };
  expect(model.posed(seated)).toBe(seated);
  model.strike(1);
  model.turn(1);
  expect(model.posed(seated)).toBe(seated);
  expect(model.posed(hero)).toMatchObject({ clip: 'idle', heading: hero.heading });
});

test('파일 이름은 찍은 때다', () => {
  expect(photoName(new Date(2031, 0, 2, 3, 4, 5))).toBe('caravan-20310102-030405.png');
});
