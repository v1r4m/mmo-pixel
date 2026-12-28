import { expect, test } from 'vitest';
import type { FurnitureKind, Piece, Seat, Turn } from '../src/index.ts';
import {
  FIRST_HOME,
  FURNITURE,
  floorplan,
  footprint,
  layoutCode,
  layoutFrom,
  lifted,
  moved,
  ROOM,
  riders,
  slide,
  support,
  trouble,
  Walk,
} from '../src/index.ts';

const seat = (kind: FurnitureKind, column: number, row: number, turn: Turn = 0): Seat => ({
  kind,
  column,
  row,
  turn,
});
const pieces = (seats: readonly Seat[]): Piece[] => seats.map((one, i) => ({ id: i + 1, ...one }));
const home = pieces(FIRST_HOME);
const idOf = (kind: FurnitureKind): number => home.find((one) => one.kind === kind)?.id ?? 0;

test('바닥, 벽, 가구 위에 놓는다. 겹치거나 삐져나오면 놓지 못한다', () => {
  expect(trouble([])).toBeUndefined();
  expect(trouble([seat('shelf', 0, 0)])).toBeUndefined();
  for (const [column, row] of [
    [-1, 0],
    [26, 0],
    [0, 11],
    [0.5, 0],
    [Number.NaN, 0],
  ] as const)
    expect(trouble([seat('shelf', column, row)]), `${column},${row}`).toBe('room');
  expect(trouble([seat('shelf', 0, 0), seat('chest', 2, 1)])).toBe('room');
  // 맞닿는 것은 겹친 것이 아니다
  expect(trouble([seat('shelf', 0, 0), seat('chest', 3, 0)])).toBeUndefined();
  // 바퀴 덮개
  expect(trouble([seat('chest', 5, 10)])).toBe('room');
});

test('위에 올리는 것은 받치는 가구에 온전히 얹혀야 한다', () => {
  const table = seat('table', 0, 0);
  expect(trouble([table, seat('globe', 0, 0), seat('globe', 2, 1)])).toBeUndefined();
  expect(trouble([table, seat('globe', 3, 0)])).toBe('room');
  expect(trouble([table, seat('globe', 1, 0), seat('globe', 0, 0)])).toBe('room');
  expect(trouble([seat('globe', 0, 0)])).toBe('room');
  // 침대와 조리대 위에는 놓지 못한다
  expect(trouble([seat('bed', 0, 0), seat('globe', 0, 0)])).toBe('room');
  // 놓는 차례와 상관없다
  expect(trouble([seat('globe', 0, 0), table])).toBeUndefined();
});

test('벽에는 창과 선반과 키 큰 가구를 피해 걸고, 돌리지 못한다', () => {
  expect(trouble([seat('cards', 18, 8)])).toBeUndefined();
  expect(trouble([seat('cards', 18, 8, 1)])).toBe('room');
  // 부엌 선반, 침대 옆 창, 천장
  for (const [column, row] of [
    [13, 8],
    [3, 5],
    [18, 9],
  ] as const)
    expect(trouble([seat('cards', column, row)]), `${column},${row}`).toBe('room');
  expect(trouble([seat('cards', 18, 2), seat('fridge', 18, 0)])).toBe('room');
  expect(trouble([seat('cards', 18, 2), seat('fridge', 18, 1)])).toBeUndefined();
  // 책장 위의 지구본에도 닿지 않아야 한다
  const shelf = [seat('cards', 18, 8), seat('shelf', 18, 0)];
  expect(trouble([...shelf, seat('globe', 18, 0)])).toBe('room');
  expect(trouble([...shelf, seat('globe', 18, 1)])).toBeUndefined();
});

test('문 앞을 막거나 다른 가구로 가는 길을 끊으면 놓지 못한다', () => {
  expect(trouble([seat('chest', 18, 8)])).toBe('path');
  // 안에서 설 수는 있어도 문지방이 막힌다
  expect(trouble([seat('chest', 18, 10)])).toBe('path');
  expect(trouble([seat('chest', 21, 9)])).toBeUndefined();
  // 방을 가로지르는 벽. 너머에 가구가 없으면 괜찮고, 있으면 안 된다
  const wall = [seat('bed', 12, 0, 1), seat('chest', 13, 9)];
  expect(trouble(wall)).toBeUndefined();
  expect(trouble([...wall, seat('lamp', 2, 4)])).toBe('path');
  expect(trouble([wall[0] as Seat, seat('lamp', 2, 4)])).toBeUndefined();
});

test('길이 있다고 한 곳에는 실제 걸음으로 닿는다', () => {
  // 앞뒤로 한 칸만 남긴 통로
  const plan = floorplan([seat('bed', 9, 2), seat('chest', 11, 8)], 0);
  const walk = new Walk(plan);
  const [x, z] = [-2.4, -(ROOM.back - 7.5 * ROOM.cell) / 32];
  expect(walk.has(x, z)).toBe(true);
  let at = { x: plan.door.x, z: plan.door.inside };
  at = slide(plan.ground, at, 0, z - at.z);
  at = slide(plan.ground, at, x - at.x, 0);
  expect(at.x).toBeCloseTo(x);
  // 가구 속과 막힌 곳은 아니다
  expect(walk.has(-1.5, -2)).toBe(false);
});

test('옮기면 위에 놓인 것도 따라가고, 네 번 돌리면 제자리다', () => {
  const at = { column: 5, row: 5, turn: 0 as Turn };
  const table = idOf('table');
  const alone = home.filter(({ kind }) => kind === 'table' || kind === 'tea' || kind === 'bed');
  let layout = moved(alone, table, at) ?? [];
  expect(layout.find(({ kind }) => kind === 'tea')).toMatchObject({ column: 6, row: 6, turn: 0 });
  expect(layout.find(({ kind }) => kind === 'bed')).toBe(alone.find(({ kind }) => kind === 'bed'));
  const before = layout;
  for (const turn of [1, 2, 3, 0] as const) {
    layout = moved(layout, table, { ...at, turn }) ?? [];
    const [under, tea] = [layout.find(({ id }) => id === table), layout.find(({ kind }) => kind === 'tea')];
    if (!under || !tea) throw new Error('없어졌다');
    expect(support(tea, layout), `${turn}`).toBe(under);
    expect(tea.turn).toBe(turn);
    expect(footprint(under)).toEqual(turn % 2 ? [2, 4] : [4, 2]);
  }
  expect(layout).toEqual(before);
  // 앞(row 1)에 있던 것은 한 번 돌리면 왼쪽(column 0)에 온다
  expect(moved(before, table, { ...at, turn: 1 })?.find(({ kind }) => kind === 'tea')).toMatchObject({
    column: 5,
    row: 6,
  });
  expect(moved(home, 99, at)).toBeUndefined();
});

test('치우면 위에 놓인 것도 함께 치운다', () => {
  const kinds = (id: number) => lifted(home, id).map(({ kind }) => kind);
  expect(kinds(idOf('fridge'))).toEqual(['fridge', 'radio']);
  expect(kinds(idOf('radio'))).toEqual(['radio']);
  expect(kinds(99)).toEqual([]);
  expect(riders(home[0] as Piece, home)).toEqual([]);
});

test('상태의 글로 적었다 읽어도 같고, 모르는 가구는 뺀다', () => {
  const all = home.map((piece) => ({ turn: 0 as Turn, ...piece }));
  expect(layoutFrom(layoutCode(all))).toEqual(all);
  expect(layoutFrom('')).toEqual([]);
  expect(layoutFrom('1.bed.0.0.3 2.toString.0.0.0 3.jukebox.1.1.0')).toEqual([
    { id: 1, ...seat('bed', 0, 0, 3) },
  ]);
  expect(Object.keys(FURNITURE).some((kind) => /[. |]/.test(kind))).toBe(false);
});
