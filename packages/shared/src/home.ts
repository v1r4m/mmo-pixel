import { CAMPER } from './camper.ts';
import { TEXELS_PER_METER } from './constants.ts';
import type { Exterior } from './exterior.ts';
import { BARE } from './exterior.ts';
import type { Seat } from './furniture.ts';
import { furnitureOf, ROOM } from './furniture.ts';
import { footprint } from './layout.ts';
import type { Block, Ground } from './sim/ground.ts';
import type { Door } from './sim/move.ts';

const M = 1 / TEXELS_PER_METER;

/** 가는 기둥의 자리 */
export const post = (x: number, z: number, r = 0.08): Block => ({
  left: x - r,
  right: x + r,
  back: z - r,
  front: z + r,
});

/** 세워 둔 집이 길에서 차지하는 자리. x는 차의 원점 */
export const homeBlocks = (
  x: number,
  { awning, yard }: Pick<Exterior, 'awning' | 'yard'> = BARE,
): readonly Block[] => [
  // 차체와 앞머리. 뒤로는 돌아가지 못한다: 차에 가려 주인공이 보이지 않는다
  { left: x - 4.5, right: x + 4.75, back: -5.4, front: 0.04 },
  // 디딤판
  { left: x + 0.28, right: x + 1.12, back: 0, front: 0.34 },
  // 차양 기둥
  ...(awning ? [post(x - 1.81, 1.2), post(x + 1.81, 1.2)] : []),
  // 내놓은 의자와 상
  ...yard.flatMap((what, i): Block[] => {
    const { at, w, back, front } = CAMPER.yard;
    const left = x + ((at[i] ?? 0) - CAMPER.size[0] / 2) * M;
    return what ? [{ left, right: left + w * M, back, front }] : [];
  }),
];

/** 길에 선 차의 나눔 상자. 뒤로 끼어들지 못하게 차에 붙은 것으로 친다 */
export function boxBlock(x: number): Block {
  const left = x + (CAMPER.box.x - CAMPER.size[0] / 2) * M;
  return { left, right: left + CAMPER.box.w * M, back: 0.04, front: CAMPER.box.front };
}

/** 서버 없이 걷는 장면에 하나뿐인 집의 번호 */
export const ONLY_HOME = 'home';

/** 가구 사이로 걸을 수 있는 바닥과 문. at은 차의 원점이 놓인 x */
export function floorplan(layout: readonly Seat[], at: number): { ground: Ground; door: Door } {
  const { x, back, cell, columns, floor } = ROOM;
  const X = (texel: number): number => at + (texel - CAMPER.size[0] / 2) * M;
  // 벽에 걸거나 가구 위에 올린 것은 걸음을 막지 않는다
  const floored = layout.filter(({ kind }) => furnitureOf(kind).on === 'floor');
  const blocks = floored.map((seat) => {
    const { column, row } = seat;
    const [w, d] = footprint(seat);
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
