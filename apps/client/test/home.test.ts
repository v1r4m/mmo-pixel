import { BACK_WINDOWS, FIRST_HOME, FURNITURE, insideCamper, ROOM } from '@caravan/shared';
import { expect, test } from 'vitest';
import { furnish } from '../src/world/furniture.ts';

test('처음 배치에는 가구 8종이 모두 있고, 방 안에서 겹치지 않는다', () => {
  expect(new Set(FIRST_HOME.map(({ kind }) => kind)).size).toBe(8);
  expect(Object.keys(FURNITURE)).toHaveLength(8);
  const taken = new Set<string>();
  for (const { kind, column, row } of FIRST_HOME) {
    const [w, d] = FURNITURE[kind].cells;
    expect(column + w, kind).toBeLessThanOrEqual(ROOM.columns);
    expect(row + d, kind).toBeLessThanOrEqual(ROOM.rows);
    for (let c = column; c < column + w; c++)
      for (let r = row; r < row + d; r++) {
        expect(taken.has(`${c},${r}`), `${kind} ${c},${r}`).toBe(false);
        taken.add(`${c},${r}`);
      }
  }
  // 문 앞에서 침대까지 두 줄은 비워 둔다
  for (let c = 0; c < ROOM.columns; c++) for (const r of [8, 9]) expect(taken.has(`${c},${r}`)).toBe(false);
});

test('가구의 부분은 차지한 칸을 벗어나지 않는다', () => {
  for (const [kind, { cells, parts }] of Object.entries(FURNITURE))
    for (const [name, { at, size }] of Object.entries(parts)) {
      const id = `${kind}.${name}`;
      // 등갓은 한 텍셀 넘친다
      expect(at[0], id).toBeGreaterThanOrEqual(-1);
      expect(at[0] + size[0], id).toBeLessThanOrEqual(cells[0] * ROOM.cell + 1);
      expect(at[2] + size[2], id).toBeLessThanOrEqual(cells[1] * ROOM.cell);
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
