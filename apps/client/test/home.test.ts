import type { FurnitureKind, Seat, Turn } from '@caravan/shared';
import {
  BACK_WINDOWS,
  CAMPER,
  FIRST_HOME,
  FURNITURE,
  footprint,
  insideCamper,
  ROOM,
  trouble,
} from '@caravan/shared';
import { expect, test } from 'vitest';
import { CUT, furnish, glowsOf } from '../src/world/furniture.ts';

test('처음 배치는 배치의 규칙에 맞는다', () => {
  expect(trouble(FIRST_HOME)).toBeUndefined();
});

test('가구의 부분은 차지한 칸을 벗어나지 않는다', () => {
  for (const [kind, { cells, parts, on }] of Object.entries(FURNITURE))
    for (const [name, { at, size }] of Object.entries(parts)) {
      const id = `${kind}.${name}`;
      expect(at[0], id).toBeGreaterThanOrEqual(0);
      expect(at[0] + size[0], id).toBeLessThanOrEqual(cells[0] * ROOM.cell);
      const deep = on === 'wall' ? at[1] + size[1] : at[2] + size[2];
      expect(deep, id).toBeLessThanOrEqual(cells[1] * ROOM.cell);
    }
});

test('뒷벽의 창은 차체 안에 있다', () => {
  for (const { x, y, w, h } of Object.values(BACK_WINDOWS))
    for (const [u, v] of [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ] as const)
      expect(insideCamper(u, v), `${u},${v}`).toBe(true);
});

test('가구를 옮기면 도형도 옮겨진다', () => {
  const [bed] = FIRST_HOME;
  if (!bed) throw new Error('침대가 없다');
  const left = (column: number): number => {
    const geometry = furnish([{ ...bed, column }]);
    geometry.computeBoundingBox();
    return geometry.boundingBox?.min.x ?? Number.NaN;
  };
  expect(left(4) - left(0)).toBeCloseTo(1);
});

const TURNS: readonly Turn[] = [0, 1, 2, 3];
/** 가구 하나의 세모들: 꼭짓점과 면의 방향. 붙박이는 뺀다 */
function faces(seat: Seat) {
  const geometry = furnish([seat]);
  const fixed = furnish([]).getAttribute('position').count;
  const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  return Array.from({ length: position.count - fixed }, (_, i) => ({
    x: position.getX(i) * 32 - ROOM.x,
    y: position.getY(i) * 32,
    z: position.getZ(i) * 32 + ROOM.back,
    normal: [normal.getX(i), normal.getY(i), normal.getZ(i)].map((n) => Math.round(n) + 0),
  }));
}
const floored = (Object.keys(FURNITURE) as FurnitureKind[]).filter((kind) => FURNITURE[kind].on === 'floor');

test('어느 쪽으로 돌려도 그림은 돌린 자리 안에 있고, 뒷벽을 보는 면은 없다', () => {
  for (const kind of floored)
    for (const turn of TURNS) {
      const seat = { kind, column: 6, row: 3, turn };
      const [w, d] = footprint(seat).map((n) => n * ROOM.cell) as [number, number];
      const points = faces(seat);
      expect(points.length, kind).toBeGreaterThan(0);
      for (const { x, z, normal } of points) {
        const label = `${kind} ${turn}: ${x},${z}`;
        expect(x, label).toBeGreaterThanOrEqual(48 - 0.01);
        expect(x, label).toBeLessThanOrEqual(48 + w + 0.01);
        expect(z, label).toBeGreaterThanOrEqual(24 - 0.01);
        expect(z, label).toBeLessThanOrEqual(24 + d + 0.01);
        expect(normal[2], label).toBeGreaterThanOrEqual(0);
      }
    }
});

test('한 번 돌리면 앞이 왼쪽을 본다: 소파의 등받이는 오른쪽에 있다', () => {
  // 가장 높은 윗면이 등받이다
  const rest = (turn: Turn) => {
    const points = faces({ kind: 'sofa', column: 0, row: 0, turn }).filter(({ normal }) => normal[1] === 1);
    const top = Math.max(...points.map(({ y }) => y));
    const own = points.filter(({ y }) => y === top);
    return [Math.min(...own.map(({ x }) => x)), Math.min(...own.map(({ z }) => z))].map(Math.round);
  };
  expect(TURNS.map(rest)).toEqual([
    [4, 0],
    [16, 4],
    [4, 16],
    [0, 4],
  ]);
});

test('등을 옮기면 빛나는 자리도 그만큼 옮겨지고, 치우면 없다', () => {
  const lamp = { kind: 'lamp', column: 3, row: 5 } as const;
  const at = (...layout: Seat[]) => glowsOf(layout)[0]?.at;
  const [a, b] = [at(lamp), at({ ...lamp, column: 11, row: 7 })];
  if (!a || !b) throw new Error('빛이 없다');
  expect([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).toEqual([2, 0, 0.5].map((n) => expect.closeTo(n)));
  expect(at({ ...lamp, row: 11 })?.[2]).toBeLessThan(0);
  expect(glowsOf([{ kind: 'chest', column: 3, row: 5 }])).toEqual([]);
});

test('앞을 비추는 가구는 돌리면 빛도 돌고, 밝은 것부터 센다', () => {
  const heater = { kind: 'heater', column: 10, row: 5 } as const;
  const ways = TURNS.map((turn) => {
    const [glow] = glowsOf([{ ...heater, turn }]);
    if (!glow) throw new Error('빛이 없다');
    // 차지한 두 칸의 가운데에서 잰다
    const middle = [(ROOM.x + 88 - CAMPER.size[0] / 2) / 32, (48 - ROOM.back) / 32] as const;
    return [
      Math.sign(Math.round((glow.at[0] - middle[0]) * 32)),
      Math.sign(Math.round((glow.at[2] - middle[1]) * 32)),
    ];
  });
  // 앞, 왼쪽, 뒤, 오른쪽
  expect(ways.map((way) => way.map((n) => n + 0))).toEqual([
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ]);
  // 벽을 보고 붙어 선 화면은 방을 비추지 않고, 등을 지면 비춘다
  const arcade = { kind: 'arcade', column: 0, row: 5 } as const;
  expect(glowsOf([{ ...arcade, turn: 1 }])).toEqual([]);
  expect(glowsOf([{ ...arcade, turn: 3 }])).toHaveLength(1);
  const both = glowsOf([heater, { kind: 'lamp', column: 3, row: 5 }]);
  expect(both.map(({ power }) => power)).toEqual([...both.map(({ power }) => power)].sort((a, b) => b - a));
  expect(both).toHaveLength(2);
});

test('키 큰 가구만 사람 앞에서 걷히고, 맨 아래 칸은 남는다', () => {
  const cuts = (layout: Parameters<typeof furnish>[0]) => {
    const cut = furnish(layout).getAttribute(CUT);
    return Array.from({ length: cut.count }, (_, i) => [cut.getX(i), cut.getY(i), cut.getZ(i)] as const);
  };
  const low = floored.filter((kind) => cuts([{ kind, column: 6, row: 3 }]).some(([, , keep]) => keep < 99));
  expect(low).toEqual(['shelf', 'fridge', 'arcade', 'screen', 'fridgeGreen']);
  const layout = [
    { kind: 'shelf', column: 6, row: 3 },
    { kind: 'globe', column: 6, row: 4 },
  ] as const;
  expect(cuts(layout)).toHaveLength(furnish(layout).getAttribute('position').count);
  expect(cuts(layout)[0]?.[2]).toBeCloseTo((ROOM.floor + 20) / 32);
  // 그 위에 얹힌 것은 하나도 남지 않는다. 제 가운데로 거리를 잰다
  const globe = cuts(layout).filter(([, , keep]) => keep === 0);
  expect(globe).toHaveLength(6);
  expect(globe[0]).toEqual([(ROOM.x + 56) / 32, (36 - ROOM.back) / 32, 0]);
});
