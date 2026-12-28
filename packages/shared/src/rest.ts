import { CAMPER } from './camper.ts';
import { TEXELS_PER_METER } from './constants.ts';
import type { Exterior } from './exterior.ts';
import type { FurnitureKind, Seat } from './furniture.ts';
import { furnitureOf, ROOM } from './furniture.ts';
import { floorplan } from './home.ts';
import { footprint } from './layout.ts';
import type { Block, Ground } from './sim/ground.ts';
import { FOOT, free } from './sim/ground.ts';
import type { Mover, Rest } from './sim/move.ts';

/**
 * 앉고 눕고 기대는 자리. 가구의 배치와 차의 마당에서 셈하므로 따로 저장하지 않는다.
 * 서버가 누가 앉을지 정하고, 화면은 같은 함수로 고를 수 있는 자리를 보인다
 */
export interface Perch {
  /** 자리를 가리키는 글. 가구를 옮기면 달라지므로, 옛 배치를 보고 한 부탁은 저절로 거절된다 */
  readonly id: string;
  readonly rest: Rest;
  /** 몸이 놓이는 곳, m */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  /** 손이 닿아야 하는 것의 네모 */
  readonly reach: Block;
  /** 다가서는 곳. 가까운 자리를 고를 때 잰다 */
  readonly from: { readonly x: number; readonly z: number };
  /** 운전석이다 */
  readonly wheel?: true;
}

/** 자리를 잡겠다는 부탁의 답. far: 닿지 않거나 없는 자리, taken: 남이 있다 */
export type RestReply =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'bad' | 'fast' | 'far' | 'taken' };

const M = 1 / TEXELS_PER_METER;
/** 앉은 사람을 가구의 앞면보다 이만큼 앞에 그린다. 종아리가 가구에 묻히지 않는다, 텍셀 */
const AHEAD = 1.5;
/** 자리의 네모에서 이만큼 안에 서면 쉴 수 있다, m. 앉는 자리는 앞에 놓인 상 너머에서도 닿는다 */
const REACH: Readonly<Record<Rest, number>> = { sit: 0.8, lie: 0.8, lean: 0.35, recline: 0.8 };

/** 비스듬히 보는 각 */
const ASIDE = Math.PI / 4;

/** 가구에서 쉬는 자리. 가구의 왼쪽 뒤에서 잰 텍셀. 앞은 +z */
interface Spot {
  readonly rest: Rest;
  readonly x: number;
  /** 누운 등이 닿는 높이. 앉거나 기댄 사람은 발이 바닥에 닿으므로 0이다 */
  readonly high: number;
  readonly z: number;
  /** 가구의 앞면 */
  readonly edge: number;
  /** 오른쪽으로 비스듬히 보면 1, 왼쪽이면 -1. 나란히 앉은 둘은 서로를 향한다 */
  readonly aside?: 1 | -1;
}
const sit = (x: number, z: number, edge: number): Spot => ({ rest: 'sit', x, high: 0, z, edge });
const lean = (x: number, edge: number): Spot => ({ rest: 'lean', x, high: 0, z: edge, edge, aside: 1 });
const SOFA: readonly Spot[] = [
  { ...sit(11, 16, 23), aside: 1 },
  { ...sit(29, 16, 23), aside: -1 },
];
const ARMCHAIR = [sit(16, 15, 22)];
const BED: readonly Spot[] = [
  sit(16, 32, 40),
  { rest: 'lie', x: 37, high: 19, z: 21, edge: 40 },
  sit(58, 32, 40),
];
const SPOTS: Partial<Record<FurnitureKind, readonly Spot[]>> = {
  bed: BED,
  bedFaded: BED,
  sofa: SOFA,
  sofaPlum: SOFA,
  armchair: ARMCHAIR,
  armchairCream: ARMCHAIR,
  stool: [sit(8, 8, 14)],
  bench: [
    { ...sit(10, 8, 15), aside: 1 },
    { ...sit(30, 8, 15), aside: -1 },
  ],
  stove: [lean(33, 24)],
  cabinet: [lean(16, 14)],
  cabinetMint: [lean(16, 14)],
  washer: [lean(12, 21)],
  fridge: [lean(12, 22)],
  fridgeGreen: [lean(12, 22)],
};

const idOf = (rest: Rest, x: number, z: number): string => `${rest}:${x.toFixed(2)}:${z.toFixed(2)}`;

/** 가구 하나에서 쉬는 자리들. at은 차의 원점 */
function perchesOf(seat: Seat, at: number, ground: Ground): Perch[] {
  const { kind, column, row, turn = 0 } = seat;
  const [w, d] = furnitureOf(kind).cells;
  const [wide, deep] = [w * ROOM.cell, d * ROOM.cell];
  const [fw, fd] = footprint(seat);
  const [left, back] = [ROOM.x + column * ROOM.cell, row * ROOM.cell];
  const X = (texel: number): number => at + (left + texel - CAMPER.size[0] / 2) * M;
  const Z = (texel: number): number => (back + texel - ROOM.back) * M;
  /** 돌린 가구 안의 한 점. 위에서 보아 시계 방향이고, 한 번 돌리면 앞이 왼쪽을 본다 */
  const turned = (x: number, z: number): { x: number; z: number } => {
    const [tx, tz] = [
      [x, z],
      [deep - z, x],
      [wide - x, deep - z],
      [z, wide - x],
    ][turn] as [number, number];
    return { x: X(tx), z: Z(tz) };
  };
  const block = { left: X(0), right: X(fw * ROOM.cell), back: Z(0), front: Z(fd * ROOM.cell) };
  const front = Math.PI / 2 + (turn * Math.PI) / 2;
  const floor = ROOM.floor * M;
  return (SPOTS[kind] ?? []).flatMap(({ rest, x, high, z, edge, aside = 0 }): Perch[] => {
    // 옆이나 뒤로 돌린 가구에서는 똑바로 본다
    const heading = turn === 0 ? front - aside * ASIDE : front;
    const from = turned(x, edge + 4);
    if (rest === 'lean') {
      // 기댈 자리에 다른 것이 있으면 기댈 수 없다
      const gap = (turn % 2 ? FOOT.x : FOOT.z) / M + 0.2;
      const here = turned(x, edge + gap);
      if (!free(ground, here.x, here.z)) return [];
      return [{ id: idOf(rest, here.x, here.z), rest, ...here, y: floor, heading, reach: block, from }];
    }
    // 앞뒤로 누운 사람은 그리지 못한다. 옆으로 돌린 침대에는 걸터앉기만 한다
    if (rest === 'lie' && turn % 2) return [];
    // 등을 보이고 앉은 사람은 등받이 안쪽으로 모은다: 어깨가 팔걸이로 새지 않는다
    // 보는 사람 쪽을 보고 앉으면 가구 앞에, 아니면 엉덩이가 닿는 곳에 세운다
    const here = turned(
      turn === 2 ? x + Math.sign(wide / 2 - x) * 3 : x,
      rest === 'sit' && turn === 0 ? edge + AHEAD : z,
    );
    const y = floor + high * M;
    // 누우면 머리가 침대 머리맡에 온다
    const way = rest === 'lie' ? (turn === 0 ? 0 : Math.PI) : heading;
    return [{ id: idOf(rest, here.x, here.z), rest, ...here, y, heading: way, reach: block, from }];
  });
}

/** 차 안의 자리들. at은 차의 원점이 놓인 x */
export function perchesIn(layout: readonly Seat[], at: number): Perch[] {
  const { ground } = floorplan(layout, at);
  return layout.flatMap((seat) => perchesOf(seat, at, ground));
}

/** 운전석. 차에 붙어 있어 배치와 무관하다. at은 차의 원점이 놓인 x */
export function wheelIn(at: number): Perch {
  const X = (texel: number): number => at + (texel - CAMPER.size[0] / 2) * M;
  const Z = (texel: number): number => (texel - ROOM.back) * M;
  const right = ROOM.x + ROOM.columns * ROOM.cell;
  // `FIXTURES.cab`의 방석 앞에 앉아 앞 유리를 본다. 등받이에 붙어야 얼굴이 앞 기둥에 가리지 않는다
  const here = { x: X(right + 4), z: Z(77 + AHEAD) };
  return {
    id: idOf('sit', here.x, here.z),
    rest: 'sit',
    ...here,
    // 방석이 소파보다 높다. 발은 바퀴 덮개 뒤라 보이지 않는다
    y: (ROOM.floor + 4) * M,
    heading: 0,
    reach: { left: X(right), right: X(right + 20), back: Z(55), front: Z(77) },
    from: { x: X(right - 8), z: Z(66) },
    wheel: true,
  };
}

/** 마당에 앉는 자리. 차례는 `Exterior.yard`의 번호이고, 자리의 왼쪽 끝에서 잰 텍셀이다. 그림은 client/world/yard.ts */
const YARD_SITS: readonly (readonly number[])[] = [[], [11, 45], [15], [22, 43], [18], [7, 49]];
/** 젖혀 앉는 의자의 번호 */
const DECK = 4;
/** 차의 옆면에 기대는 자리, 옆면 그림의 x */
const SIDE = [48, 78, 142, 188] as const;

/** 차 밖의 자리들. street는 다른 것이 막지 않는지 보는 길 */
export function perchesBy({ yard }: Pick<Exterior, 'yard'>, at: number, street: Ground): Perch[] {
  const X = (texel: number): number => at + (texel - CAMPER.size[0] / 2) * M;
  const { at: berths, w, back, front } = CAMPER.yard;
  const heading = Math.PI / 2;
  const sits = yard.flatMap((what, i) => {
    const left = berths[i] ?? 0;
    const reach = { left: X(left), right: X(left + w), back, front };
    const seats = YARD_SITS[what] ?? [];
    return seats.map((x, n): Perch => {
      const z = front + AHEAD * M;
      const here = { x: X(left + x), z };
      const rest = what === DECK ? 'recline' : 'sit';
      // 나란하면 서로를 향하고, 혼자면 앞을 본다
      const aside = seats.length < 2 ? 0 : n ? -1 : 1;
      return {
        id: idOf(rest, here.x, z),
        rest,
        ...here,
        y: 0,
        heading: heading - aside * ASIDE,
        reach,
        from: here,
      };
    });
  });
  const leans = SIDE.flatMap((texel): Perch[] => {
    const [x, z] = [X(texel), 0.04 + FOOT.z + 0.01];
    // 의자 뒤에 끼어 서지 않는다
    if (!free(street, x, z) || !free(street, x, z + 0.4)) return [];
    const reach = { left: x - FOOT.x, right: x + FOOT.x, back: 0, front: z };
    return [
      {
        id: idOf('lean', x, z),
        rest: 'lean',
        x,
        y: 0,
        z,
        heading: heading - ASIDE,
        reach,
        from: { x, z: z + 0.2 },
      },
    ];
  });
  return [...sits, ...leans];
}

/** 발을 디딘 곳. 쉬는 동안에는 일어설 자리다 */
export const footing = ({ x, z, resting }: Pick<Mover, 'x' | 'z' | 'resting'>): { x: number; z: number } =>
  resting ?? { x, z };

export const reaches = (
  { rest, reach }: Perch,
  { x, z }: { readonly x: number; readonly z: number },
): boolean =>
  Math.hypot(Math.max(reach.left - x, 0, x - reach.right), Math.max(reach.back - z, 0, z - reach.front)) <
  REACH[rest];

/** 이 몸이 그 자리에 있는지 */
export const sitsAt = ({ x, z }: Perch, who: { readonly x: number; readonly z: number }): boolean =>
  Math.abs(who.x - x) < 0.05 && Math.abs(who.z - z) < 0.05;

/** 손이 닿는 빈 자리 가운데 가장 가까운 것 */
export function nearest(
  perches: readonly Perch[],
  who: { readonly x: number; readonly z: number },
  others: readonly { readonly x: number; readonly z: number }[],
): Perch | undefined {
  const far = ({ from }: Perch): number => Math.hypot(from.x - who.x, from.z - who.z);
  return perches
    .filter((perch) => reaches(perch, who) && !others.some((other) => sitsAt(perch, other)))
    .sort((a, b) => far(a) - far(b))[0];
}

/** 자리를 잡은 몸. 일어서면 지금 선 곳으로 돌아간다 */
export const settled = (before: Mover, { rest, x, y, z, heading }: Perch): Mover => ({
  x,
  y,
  z,
  heading,
  gait: rest,
  within: before.within,
  home: before.home,
  rest: 0,
  held: before.held,
  resting: footing(before),
});

/** 지금 쉴 수 있는 몸인지. 문을 지나거나 구르는 동안에는 쉬지 못한다 */
export const canRest = ({ passing, roll, within }: Mover): boolean =>
  !passing && !roll && (within === 0 || within === 1);
