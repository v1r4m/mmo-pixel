import { BACK_WINDOWS, FIRST_HOME, FURNITURE, insideCamper, ROOM, trouble } from '@caravan/shared';
import { expect, test } from 'vitest';
import { furnish } from '../src/world/furniture.ts';

test('처음 배치에는 가구가 모두 있고, 배치의 규칙에 맞는다', () => {
  expect(new Set(FIRST_HOME.map(({ kind }) => kind))).toEqual(new Set(Object.keys(FURNITURE)));
  expect(trouble(FIRST_HOME)).toBeUndefined();
});

test('가구의 부분은 차지한 칸을 벗어나지 않는다', () => {
  for (const [kind, { cells, parts, on }] of Object.entries(FURNITURE))
    for (const [name, { at, size }] of Object.entries(parts)) {
      const id = `${kind}.${name}`;
      // 등갓은 한 텍셀 넘친다
      expect(at[0], id).toBeGreaterThanOrEqual(-1);
      expect(at[0] + size[0], id).toBeLessThanOrEqual(cells[0] * ROOM.cell + 1);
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
