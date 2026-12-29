import { createRng, FIRST_HOME, FURNITURE, floorplan, ONLY_HOME, ROOM } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Framing, Zone } from '../src/engine/framing.ts';
import { viewAt } from '../src/engine/framing.ts';
import type { Hero, Place, Steer } from '../src/entities/hero.ts';
import { ENTER, follow, free, standing, walk } from '../src/entities/hero.ts';

const home = { id: ONLY_HOME, ...floorplan(FIRST_HOME, 0) };
const place: Place = {
  street: {
    bounds: { left: -8, right: 8, back: -4, front: 5 },
    blocks: [
      { left: -4.5, right: 4.5, back: -4, front: 0.04 },
      { left: 2, right: 2.1, back: 1, front: 1.1 },
    ],
  },
  homes: [home],
};
const go = (x: number, z: number, fast = false): Steer => ({ x, z, fast });
const DT = 1 / 60;

test('아무렇게나 2만 프레임을 걸어도 벽과 가구를 뚫지 않고, 문으로만 드나든다', () => {
  const rng = createRng(7);
  let hero: Hero = standing(0, 2, 0);
  let steer = go(0, 0);
  let visits = 0;
  for (let i = 0; i < 20_000; i++) {
    if (i % 25 === 0) steer = go(Math.floor(rng() * 3) - 1, Math.floor(rng() * 3) - 1, rng() < 0.3);
    // 가끔 문 앞으로 옮겨 드나들 기회를 준다
    if (i % 900 === 0 && hero.within === 0 && !hero.passing) hero = standing(home.door.x, 0.7, 0);
    const before = hero;
    // 느린 프레임도 섞는다
    hero = walk(hero, steer, rng() < 0.05 ? 0.1 : DT, place);
    if (hero.passing) continue;
    if (before.passing && hero.within === 1) visits++;
    expect([0, 1]).toContain(hero.within);
    expect(free(hero.within ? home.ground : place.street, hero.x, hero.z), `${i}: ${hero.x}, ${hero.z}`).toBe(
      true,
    );
    expect(hero.y).toBe(hero.within ? home.door.floor : 0);
  }
  expect(visits).toBeGreaterThan(3);
});

test('문을 밀면 0.4초에 들어가고, 나오는 데도 같다', () => {
  let hero: Hero = standing(home.door.x + 0.1, 0.7, 0);
  const cross = (steer: Steer, to: number): number => {
    let frames = 0;
    while (!hero.passing) hero = walk(hero, steer, DT, place);
    for (; hero.within !== to; frames++) hero = walk(hero, steer, DT, place);
    return frames * DT;
  };
  expect(Math.abs(cross(go(0, -1), 1) - ENTER)).toBeLessThan(2 * DT);
  expect(hero.y).toBe(home.door.floor);
  expect(hero.passing).toBeUndefined();
  expect(Math.abs(cross(go(0, 1), 0) - ENTER)).toBeLessThan(2 * DT);
  expect(hero.y).toBe(0);
});

test('문 앞을 옆으로 지나가면 들어가지 않는다', () => {
  let hero: Hero = standing(home.door.x - 1.5, 0.55, 0);
  for (let i = 0; i < 120; i++) hero = walk(hero, go(1, 0), DT, place);
  expect(hero.within).toBe(0);
  expect(hero.x).toBeGreaterThan(home.door.x + 1);
});

test('벽을 비스듬히 밀면 미끄러지고, 정면으로 밀면 선다', () => {
  let hero: Hero = standing(-3, 0.2, 0);
  hero = walk(hero, go(1, -1), 0.1, place);
  expect(hero.x).toBeGreaterThan(-3);
  expect(hero.clip).toBe('walk');
  expect(walk(standing(-3, 2, 0), go(1, 0, true), 0.1, place).clip).toBe('run');
  for (let i = 0; i < 30; i++) hero = walk(hero, go(0, -1), DT, place);
  expect(hero.clip).toBe('idle');
});

test('집 안의 문에서 모든 가구 앞까지 걸어갈 수 있다', () => {
  const STEP = 0.05;
  const key = (i: number, j: number): string => `${i},${j}`;
  const at = (i: number, j: number) => ({ x: home.door.x + i * STEP, z: home.door.inside + j * STEP });
  const seen = new Set([key(0, 0)]);
  const queue: [number, number][] = [[0, 0]];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [i, j] = next;
    for (const [a, b] of [
      [i + 1, j],
      [i - 1, j],
      [i, j + 1],
      [i, j - 1],
    ] as const) {
      const { x, z } = at(a, b);
      if (seen.has(key(a, b)) || !free(home.ground, x, z)) continue;
      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }
  const spots = [...seen].map((k) => {
    const [i = 0, j = 0] = k.split(',').map(Number);
    return at(i, j);
  });
  FIRST_HOME.filter(({ kind }) => FURNITURE[kind].on === 'floor').forEach(({ kind, column, row }, n) => {
    const block = home.ground.blocks[n];
    if (!block) throw new Error(kind);
    const [w, d] = FURNITURE[kind].cells;
    expect((block.right - block.left) * 4).toBeCloseTo(w);
    expect((block.front - block.back) * 4).toBeCloseTo(d);
    expect(column + w).toBeLessThanOrEqual(ROOM.columns);
    expect(row).toBeGreaterThanOrEqual(0);
    const near = Math.min(
      ...spots.map(({ x, z }) =>
        Math.hypot(
          Math.max(block.left - x, 0, x - block.right),
          Math.max(block.back - z, 0, z - block.front),
        ),
      ),
    );
    expect(near, kind).toBeLessThan(0.45);
  });
});

test('구역을 드나들어도 구도가 튀지 않고, 초점의 깊이는 늘 주인공이다', () => {
  const usual: Framing = { pitch: 10, lift: 3, toward: { x: 0, pull: 0.5 } };
  const zone: Zone = {
    left: 2,
    right: 4,
    back: -1,
    front: 1,
    ease: 2,
    pitch: 5,
    lift: 4,
    toward: { x: 6, pull: 0.5 },
  };
  let before = viewAt(usual, [zone], { x: -3, y: 0, z: 0 });
  for (let x = -3; x < 9; x += 0.05) {
    const view = viewAt(usual, [zone], { x, y: 0, z: 0 });
    expect(Math.abs(view.focus.x - before.focus.x)).toBeLessThan(0.2);
    expect(Math.abs(view.pitch - before.pitch)).toBeLessThan(0.3);
    expect(view.focus.z).toBe(0);
    before = view;
  }
  expect(viewAt(usual, [zone], { x: 3, y: 0, z: 0 }).pitch).toBe(5);
});

test('그림이 판정보다 늦게 멈춰도 미끄러지는 동안은 다리를 젓고, 다 멈추면 선다', () => {
  const running: Hero = { ...standing(0, 2, 0), gait: 'run', clip: 'run', phase: 0.3 };
  const gliding = follow(running, { ...standing(0.05, 2, 0) }, DT);
  expect(gliding.clip).toBe('run');
  expect(gliding.phase).toBeGreaterThan(0.3);
  expect(follow(gliding, { ...standing(0.05, 2, 0) }, DT)).toMatchObject({ clip: 'idle', phase: 0 });
});
