import type { Furniture, Placed, Seat } from '@caravan/shared';
import { CAMPER, FIXTURES, FURNITURE, FURNITURE_PARTS, ROOM, TEXELS_PER_METER } from '@caravan/shared';
import type { BufferGeometry } from 'three/webgpu';
import { Quads } from '../engine/geometry.ts';
import type { Door, Ground } from '../entities/hero.ts';

const M = 1 / TEXELS_PER_METER;
type Spot = readonly [x: number, y: number, z: number];

const placed = new Map(FURNITURE_PARTS.map((part) => [part.id, part]));

/** 부분 하나의 앞면, 윗면, 양 옆면. spot은 왼쪽 아래 뒤, z는 앞이 양수 */
function add(quads: Quads, { size: [w, h, d], sheet: [u, v] }: Placed, [x, y, z]: Spot): void {
  const face = (
    corner: readonly [Spot, Spot, Spot, Spot],
    [fu, fv, fw, fh]: readonly [number, number, number, number],
  ): void =>
    quads.add(corner.map((c) => c.map((n) => n * M)) as unknown as Parameters<Quads['add']>[0], [
      [fu * M, fv * M],
      [(fu + fw) * M, fv * M],
      [(fu + fw) * M, (fv + fh) * M],
      [fu * M, (fv + fh) * M],
    ]);
  const [r, t, f] = [x + w, y + h, z + d];
  face(
    [
      [x, y, f],
      [r, y, f],
      [r, t, f],
      [x, t, f],
    ],
    [u, v, w, h],
  );
  if (!d) return;
  face(
    [
      [x, t, f],
      [r, t, f],
      [r, t, z],
      [x, t, z],
    ],
    [u, v + h, w, d],
  );
  face(
    [
      [r, y, f],
      [r, y, z],
      [r, t, z],
      [r, t, f],
    ],
    [u + w, v, d, h],
  );
  // 왼쪽 옆면은 같은 그림을 뒤집어 쓴다
  face(
    [
      [x, y, z],
      [x, y, f],
      [x, t, f],
      [x, t, z],
    ],
    [u + w + d, v, -d, h],
  );
}

/**
 * 방의 가구를 한 덩어리로. 자리는 차의 옆면 그림과 같은 텍셀이고 z는 뒷벽이 -ROOM.back이다.
 * 그림 한 장, 도형 하나라 가구가 늘어도 그리기는 한 번이다.
 */
export function furnish(layout: readonly Seat[]): BufferGeometry {
  const quads = new Quads();
  const put = (kind: string, furniture: Furniture, x: number, y: number, z: number): void => {
    for (const name of Object.keys(furniture.parts)) {
      const part = placed.get(`${kind}.${name}`);
      if (part) add(quads, part, [x + part.at[0], y + part.at[1], z + part.at[2]]);
    }
  };
  const { x, floor, back, cell, columns } = ROOM;
  for (const { kind, column, row } of layout)
    put(kind, FURNITURE[kind], x + column * cell, floor, row * cell - back);
  const right = x + columns * cell;
  put('cab', FIXTURES.cab, right + 2, floor, -back);
  put('loft', FIXTURES.loft, right, 70, -back);
  return quads.build();
}

/** 가구 사이로 걸을 수 있는 바닥과 문. at은 차의 원점이 놓인 x */
export function floorplan(layout: readonly Seat[], at: number): { ground: Ground; door: Door } {
  const { x, back, cell, columns, floor } = ROOM;
  const X = (texel: number): number => at + (texel - CAMPER.size[0] / 2) * M;
  const blocks = layout.map(({ kind, column, row }) => {
    const [w, d] = FURNITURE[kind].cells;
    const left = x + column * cell;
    return {
      left: X(left),
      right: X(left + w * cell),
      back: (row * cell - back) * M,
      front: ((row + d) * cell - back) * M,
    };
  });
  // 바퀴 덮개
  for (const wheel of CAMPER.wheels)
    blocks.push({ left: X(wheel - 20), right: X(wheel + 20), back: -0.48, front: 0 });
  const { door } = CAMPER;
  return {
    ground: { bounds: { left: X(x), right: X(x + columns * cell), back: -back * M, front: -0.2 }, blocks },
    door: { x: X(door.x + door.w / 2), half: 0.32, outside: 0.5, inside: -0.75, floor: floor * M },
  };
}
