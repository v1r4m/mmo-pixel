import { expect, test } from 'vitest';
import type { Exterior, Mover, Perch, Seat, Turn } from '../src/index.ts';
import {
  advance,
  bodyOf,
  Camp,
  canRest,
  commandOf,
  FIRST_HOME,
  FURNITURE,
  floorplan,
  footing,
  free,
  homeBlocks,
  moverOf,
  nearest,
  perchesBy,
  perchesIn,
  reaches,
  settled,
  standing,
  step,
  Walk,
} from '../src/index.ts';

const DT = 1 / 20;
const HOME = { id: 'h', ...floorplan(FIRST_HOME, 0) };
const PLACE = {
  street: { bounds: { left: -20, right: 20, back: -20, front: 20 }, blocks: [] },
  homes: [HOME],
};
const STILL = { x: 0, z: 0, slow: false };
const inside = (x: number, z: number): Mover => standing(x, z, 0, HOME.door.floor, 1, 'h');
const pick = (perches: readonly Perch[], rest: string): Perch => {
  const found = perches.find((perch) => perch.rest === rest);
  if (!found) throw new Error(`자리가 없다: ${rest}`);
  return found;
};

test('처음 받는 차에서 앉고 눕고 기댈 수 있고, 자리마다 걸어서 닿는다', () => {
  const perches = perchesIn(FIRST_HOME, 0);
  expect(new Set(perches.map(({ rest }) => rest))).toEqual(new Set(['sit', 'lie', 'lean']));
  expect(new Set(perches.map(({ id }) => id)).size).toBe(perches.length);
  const walk = new Walk(HOME);
  for (const perch of perches) {
    let near = false;
    for (let x = -4; x < 4; x += 0.1)
      for (let z = -3; z < 0; z += 0.1) near ||= walk.has(x, z) && reaches(perch, { x, z });
    expect(near, perch.id).toBe(true);
  }
});

test('가구를 돌리면 앉은 사람도 같은 쪽을 보고, 자리는 가구 곁을 벗어나지 않는다', () => {
  for (const turn of [0, 1, 2, 3] as Turn[]) {
    const sofa: Seat = { kind: 'sofa', column: 10, row: 4, turn };
    const perches = perchesIn([sofa], 0);
    expect(perches).toHaveLength(2);
    const ways = perches.map(({ heading }) =>
      Math.round((heading - ((turn + 1) * Math.PI) / 2) / (Math.PI / 4)),
    );
    // 보는 사람 쪽으로 놓인 소파의 두 사람은 서로를 향해 비스듬히 앉는다
    expect(ways.map((way) => way + 0)).toEqual(turn ? [0, 0] : [-1, 1]);
    for (const { x, z, reach } of perches) {
      expect(x).toBeGreaterThan(reach.left);
      expect(x).toBeLessThan(reach.right);
      expect(z).toBeGreaterThan(reach.back);
      expect(z).toBeLessThan(reach.front + 0.1);
    }
  }
  // 옆으로 돌린 침대에는 눕지 못하고 걸터앉기만 한다
  const rests = (turn: Turn) =>
    perchesIn([{ kind: 'bed', column: 0, row: 0, turn }], 0).map(({ rest }) => rest);
  expect([rests(0).includes('lie'), rests(1).includes('lie'), rests(1).includes('sit')]).toEqual([
    true,
    false,
    true,
  ]);
});

test('마당의 의자마다 앉을 자리가 있고, 의자가 막은 옆면에는 기대지 못한다', () => {
  const street = (yard: Exterior['yard']) => ({
    ...PLACE.street,
    blocks: homeBlocks(0, { awning: 0, yard }),
  });
  const count = (yard: Exterior['yard'], rest: string) =>
    perchesBy({ yard }, 0, street(yard)).filter((perch) => perch.rest === rest).length;
  expect([0, 1, 2, 3, 4, 5].map((set) => count([set, 0], 'sit'))).toEqual([0, 2, 1, 2, 0, 2]);
  expect(count([4, 0], 'recline')).toBe(1);
  expect(count([0, 0], 'lean')).toBeGreaterThan(count([1, 1], 'lean'));
  for (const perch of perchesBy({ yard: [0, 0] }, 0, street([0, 0])))
    expect(free(street([0, 0]), perch.x, perch.z)).toBe(true);
});

test('걸으면 섰던 자리에서 일어서고, 가만히 있으면 그대로다', () => {
  const up = inside(0.15, -1.5);
  for (const perch of perchesIn(FIRST_HOME, 0)) {
    const down = settled(up, perch);
    const waited = step(step(down, STILL, DT, PLACE), STILL, DT, PLACE);
    expect(waited).toMatchObject({ gait: perch.rest, x: perch.x, y: perch.y, z: perch.z });
    expect(footing(waited)).toEqual({ x: 0.15, z: -1.5 });
    const risen = step(waited, { x: -1, z: 0, slow: false }, DT, PLACE);
    expect(risen).toMatchObject({ gait: 'walk', y: HOME.door.floor });
    expect(risen.resting).toBeUndefined();
    expect(risen.x).toBeCloseTo(0.15 - 1.5 * DT);
    // 구르기를 눌러도 일어선다
    expect(step(waited, { ...STILL, roll: true }, DT, PLACE).resting).toBeUndefined();
  }
});

test('상태로 옮겼다 되돌려도 쉬는 몸은 같고, 차가 떠나면 길에 선다', () => {
  const down = settled(inside(0.15, -1.5), pick(perchesIn(FIRST_HOME, 0), 'lie'));
  expect(moverOf(bodyOf(down))).toEqual(down);
  const body = bodyOf(down);
  advance(body, commandOf(STILL), DT, { street: PLACE.street, homes: [] });
  expect(moverOf(body)).toMatchObject({ home: '', gait: 'idle', x: 0.15, y: 0, z: -1.5 });
  expect(moverOf(body).resting).toBeUndefined();
});

test('손이 닿는 빈 자리 가운데 가까운 것을 고르고, 문을 지나는 동안에는 쉬지 못한다', () => {
  const perches = perchesIn([{ kind: 'sofa', column: 10, row: 4 }], 0);
  const [a, b] = perches as [Perch, Perch];
  expect(nearest(perches, a.from, [])).toBe(a);
  expect(nearest(perches, a.from, [a])).toBe(b);
  expect(nearest(perches, a.from, [a, b])).toBeUndefined();
  expect(nearest(perches, { x: a.x, z: a.z + 2 }, [])).toBeUndefined();
  expect(canRest(inside(0, -1))).toBe(true);
  expect(canRest({ ...inside(0, -1), within: 0.5 })).toBe(false);
  expect(canRest({ ...inside(0, -1), passing: { x: 0, z: 0, way: 1 } })).toBe(false);
});

test('쉬는 자리가 있는 가구는 모두 목록에 있다', () => {
  const seats = Object.keys(FURNITURE).filter(
    (kind) => perchesIn([{ kind: kind as Seat['kind'], column: 6, row: 3 }], 0).length > 0,
  );
  for (const kind of ['bed', 'sofa', 'armchair', 'stool', 'bench']) expect(seats).toContain(kind);
});

test('운전석은 어떤 배치에서도 하나이고, 처음 받는 차에서는 걸어가 앉을 수 있다', () => {
  const camp = new Camp({
    street: { bounds: { left: -9, right: 9, back: 0, front: 4 }, blocks: [] },
    camps: [3],
    lot: 90,
  });
  camp.update([['a', { spot: 0, access: 0 }]]);
  const wheels = camp.perches('a').filter(({ wheel }) => wheel);
  expect(wheels).toHaveLength(1);
  const [wheel] = wheels as [Perch];
  const { ground } = floorplan(FIRST_HOME, 3);
  expect(free(ground, wheel.from.x, wheel.from.z)).toBe(true);
  expect(reaches(wheel, wheel.from)).toBe(true);
  expect(nearest(camp.perches('a'), wheel.from, [])).toBe(wheel);
  expect(camp.perches('').some((perch) => perch.wheel)).toBe(false);
});
