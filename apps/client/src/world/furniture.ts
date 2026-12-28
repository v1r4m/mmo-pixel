import type { Furniture, Placed, Seat, Turn } from '@caravan/shared';
import {
  CAMPER,
  FIXTURES,
  FURNITURE_PARTS,
  footprint,
  furnitureOf,
  ROOM,
  spaceOf,
  support,
  TEXELS_PER_METER,
} from '@caravan/shared';
import type { BufferGeometry } from 'three/webgpu';
import { Float32BufferAttribute } from 'three/webgpu';
import type { Vec } from '../engine/geometry.ts';
import { Quads } from '../engine/geometry.ts';

const M = 1 / TEXELS_PER_METER;
type Spot = readonly [x: number, y: number, z: number];

const placed = new Map(FURNITURE_PARTS.map((part) => [part.id, part]));

type Rect = readonly [u: number, v: number, w: number, h: number];
/** 가구 안의 자리를 방의 자리로. 돌린 가구는 여기서 돈다 */
type Turning = (x: number, z: number) => readonly [x: number, z: number];

/** 왼쪽 뒤를 붙잡고 위에서 보아 시계 방향으로 turn번 돌린다. w와 d는 돌리기 전의 크기 */
function turning(turn: Turn, w: number, d: number): Turning {
  if (turn === 1) return (x, z) => [d - z, x];
  if (turn === 2) return (x, z) => [w - x, d - z];
  if (turn === 3) return (x, z) => [z, w - x];
  return (x, z) => [x, z];
}

/** 부분 하나에서 카메라가 볼 수 있는 면들. at은 가구의 왼쪽 아래 뒤, z는 앞이 양수 */
function add(quads: Quads, part: Placed, at: Spot, turn: Turn, turned: Turning): void {
  const [w, h, d] = part.size;
  const [u, v] = part.sheet;
  const [x, y, z] = part.at;
  const [r, t, f] = [x + w, y + h, z + d];
  const face = (corners: readonly [Spot, Spot, Spot, Spot], [fu, fv, fw, fh]: Rect): void =>
    quads.add(
      corners.map(([a, b, c]) => {
        const [across, deep] = turned(a, c);
        return [(at[0] + across) * M, (at[1] + b) * M, (at[2] + deep) * M];
      }) as unknown as Parameters<Quads['add']>[0],
      [
        [fu * M, fv * M],
        [(fu + fw) * M, fv * M],
        [(fu + fw) * M, (fv + fh) * M],
        [fu * M, (fv + fh) * M],
      ],
    );
  const front: Rect = [u, v, w, h];
  const side: Rect = [u + w, v, d, h];
  const upright = (ax: number, az: number, bx: number, bz: number, rect: Rect): void =>
    face(
      [
        [ax, y, az],
        [bx, y, bz],
        [bx, t, bz],
        [ax, t, az],
      ],
      rect,
    );
  // 앞, 왼쪽, 뒤, 오른쪽
  // 왼쪽 옆면은 같은 그림을 뒤집어 쓴다
  const flipped: Rect = [u + w + d, v, -d, h];
  const walls = [
    () => upright(x, f, r, f, front),
    () => upright(x, z, x, f, flipped),
    () => upright(r, z, x, z, part.back ? [u + w + d, v, w, h] : front),
    () => upright(r, f, r, z, side),
  ];
  // 세워 둔 그림은 앞면뿐이다
  if (!d) {
    walls[0]?.();
    return;
  }
  // 속이 비었으면 건너편 면의 안쪽이 보인다
  const across = [
    () => upright(r, f, x, f, front),
    () => upright(x, f, x, z, side),
    () => upright(x, z, r, z, front),
    () => upright(r, z, r, f, flipped),
  ];
  // 뒷벽을 보는 면은 그리지 않는다. 한 번 돌리면 오른쪽 옆면이 앞을, 왼쪽 옆면이 뒤를 본다
  const back = [2, 1, 0, 3][turn];
  walls.forEach((wall, i) => {
    if (i === back) {
      if (part.open) across[i]?.();
      // 속이 빈 것의 옆은 비스듬히 스치는 가는 줄이라 점선으로 끊긴다. 앞뒤만 그린다
    } else if (!part.open || (i + turn) % 2 === 0) wall();
  });
  face(
    [
      [x, t, f],
      [r, t, f],
      [r, t, z],
      [x, t, z],
    ],
    [u, v + h, w, d],
  );
}

/** 그림이 놓여도 되는 폭. 가구의 왼쪽 끝에서 잰다, 텍셀 */
type Reach = readonly [from: number, to: number];

/** 세워 둔 그림 한 장. 돌려도 카메라를 보고, 자리만 함께 돈다. 놓인 곳의 폭 [from, to]을 넘지 않게 당긴다 */
function stand(quads: Quads, part: Placed, at: Spot, turned: Turning, [from, to]: Reach): void {
  const [w, h] = part.size;
  const [x, y, z] = part.at;
  const [middle, deep] = turned(x + w / 2, z);
  const left = Math.max(from, Math.min(middle - w / 2, to - w));
  const flat = { ...part, at: [0, 0, 0], size: [w, h, 0] } as const;
  add(quads, flat, [at[0] + Math.round(left), at[1] + y, at[2] + deep], 0, turning(0, w, 0));
}

function build(quads: Quads, kind: string, what: Furniture, turn: Turn, at: Spot, reach?: Reach): void {
  const [w, d] = what.cells.map((n) => n * ROOM.cell) as [number, number];
  const way = what.round || what.on === 'wall' ? 0 : turn;
  const turned = turning(way, w, d);
  for (const name of Object.keys(what.parts)) {
    const part = placed.get(`${kind}.${name}`);
    if (!part) continue;
    // 돌리지 않은 그림은 텍셀 하나도 옮기지 않는다
    if (part.size[2] || !way) add(quads, part, at, way, turned);
    else stand(quads, part, at, turned, reach ?? [0, way % 2 ? d : w]);
  }
}

/**
 * 꼭짓점마다 그 물건 가운데의 x와 z, 그리고 남기는 높이 y, m.
 * 뒤에 사람이 서면 이 높이의 위를 걷어 낸다. 맨 아래 칸이 남아 무엇의 뒤에 섰는지 알 수 있다
 */
export const CUT = 'cut';
/** 걷어 내지 않는 것 */
const WHOLE = [0, 0, 99] as const;
/** 꼭짓점마다 도드라져 보일 것이면 1. 꾸미는 동안 들었거나 가리킨 가구다 */
export const MARK = 'mark';
/** 키 큰 가구에서 남기는 바닥부터의 높이, 텍셀. 책장의 맨 아래 칸이다 */
const KEEP = 20;
/** 이보다 높으면 뒤에 선 사람의 얼굴까지 가린다, 텍셀 */
const TALL = 40;
const tall = (kind: Seat['kind']): boolean => {
  const { on, round, parts } = furnitureOf(kind);
  const high = Object.values(parts).map(({ at, size }) => (size[2] ? at[1] + size[1] : 0));
  return on === 'floor' && !round && Math.max(...high) > TALL;
};

/** 가구 위의 것은 받치는 가구의 폭 안에서 자리를 잡는다 */
function reachOf(seat: Seat, layout: readonly Seat[]): Reach | undefined {
  const under = support(seat, layout);
  if (!under) return undefined;
  const from = (under.column - seat.column) * ROOM.cell;
  return [from, from + footprint(under)[0] * ROOM.cell];
}

/** 사람을 가리는 키 큰 가구는 맨 아래 칸만, 그 위에 얹힌 것은 하나도 남기지 않는다 */
function cutOf(seat: Seat, space: NonNullable<ReturnType<typeof spaceOf>>, layout: readonly Seat[]): Spot {
  const under = support(seat, layout);
  if (!tall(seat.kind) && !(under && tall(under.kind))) return WHOLE;
  const [x, z] = [(space.left + space.right) / 2, (space.back + space.front) / 2 - ROOM.back];
  return [x * M, z * M, tall(seat.kind) ? (ROOM.floor + KEEP) * M : 0];
}

/**
 * 방의 가구를 한 덩어리로. 자리는 차의 옆면 그림과 같은 텍셀이고 z는 뒷벽이 -ROOM.back이다.
 * marked는 raised텍셀만큼 들어 올린다.
 * 그림 한 장, 도형 하나라 가구가 늘어도 그리기는 한 번이다.
 */
export function furnish(layout: readonly Seat[], marked: readonly Seat[] = [], raised = 0): BufferGeometry {
  const quads = new Quads();
  const { x, floor, back, cell, columns } = ROOM;
  const cuts: number[] = [];
  const marks: number[] = [];
  /** 지난번 뒤에 담은 것에 같은 값을 적는다 */
  const mark = (cut: Spot = WHOLE, on = false): void => {
    while (cuts.length < quads.size * 3) cuts.push(...cut);
    while (marks.length < quads.size) marks.push(Number(on));
  };
  for (const seat of layout) {
    const space = spaceOf(seat, layout);
    const on = marked.includes(seat);
    const at = space && ([space.left, space.low + (on ? raised : 0), space.back - back] as const);
    if (at) build(quads, seat.kind, furnitureOf(seat.kind), seat.turn ?? 0, at, reachOf(seat, layout));
    // 든 것은 사람 앞에서도 걷지 않는다
    mark(on ? undefined : space && cutOf(seat, space, layout), on);
  }
  const right = x + columns * cell;
  build(quads, 'cab', FIXTURES.cab, 0, [right + 2, floor, -back]);
  build(quads, 'loft', FIXTURES.loft, 0, [right, 70, -back]);
  mark();
  const geometry = quads.build();
  geometry.setAttribute(CUT, new Float32BufferAttribute(cuts, 3));
  geometry.setAttribute(MARK, new Float32BufferAttribute(marks, 1));
  return geometry;
}

/** 가구가 내는 빛. at은 돌리기 전 가구의 왼쪽 아래 뒤에서 잰 텍셀. 앞을 비추는 것은 앞면보다 앞에 둔다 */
interface Shine {
  readonly at: Spot;
  readonly color: number;
  readonly power: number;
  /** 빛이 닿는 거리, m */
  readonly reach: number;
}
const SHINES: Partial<Record<Seat['kind'], Shine>> = {
  // 스탠드의 빛은 갓보다 앞에서 난다. 벽에 붙어도 곁의 가구를 함께 밝힌다
  lamp: { at: [2, 40, 26], color: 0xffb878, power: 4.6, reach: 4.5 },
  lampBlue: { at: [2, 40, 26], color: 0x7fd8e8, power: 4.4, reach: 4.5 },
  heater: { at: [8, 13, 24], color: 0xff7a34, power: 2.2, reach: 3 },
  lantern: { at: [4, 8, 16], color: 0xffa850, power: 2, reach: 3 },
  neon: { at: [12, 4, 24], color: 0xff4088, power: 1.9, reach: 3 },
  aquarium: { at: [8, 8, 20], color: 0x5fd0d8, power: 1.2, reach: 2.6 },
  arcade: { at: [12, 32, 38], color: 0x86a8ff, power: 2.1, reach: 3.2 },
  tv: { at: [6, 8, 24], color: 0x9fe6dc, power: 1.6, reach: 2.6 },
  stove: { at: [12, 10, 32], color: 0xff8a3c, power: 1.2, reach: 2 },
};
/** 빛이 벽에서 떨어진 거리, 텍셀. 벽에 붙은 등이 벽만 태우지 않게 한다 */
const APART = { back: 30, front: 10, side: 8 };
/** 옆을 보게 돌린 것이 벽에 이보다 가까우면 그만큼 약해진다, 텍셀. 벽을 보고 선 화면은 방을 비추지 못한다 */
const ROOMY = 30;

export interface Glow extends Omit<Shine, 'at'> {
  /** 차의 원점에서 잰 미터 */
  readonly at: Spot;
}

/** 놓인 가구가 내는 빛. 밝은 것부터, 같으면 놓은 차례 */
export function glowsOf(layout: readonly Seat[]): Glow[] {
  const glows = layout.flatMap((seat): Glow[] => {
    const shine = SHINES[seat.kind];
    const space = spaceOf(seat, layout);
    if (!shine || !space) return [];
    const { cells, round, on } = furnitureOf(seat.kind);
    const way = round || on === 'wall' ? 0 : (seat.turn ?? 0);
    const turned = turning(way, cells[0] * ROOM.cell, cells[1] * ROOM.cell);
    const [across, deep] = turned(shine.at[0], shine.at[2]);
    const z = Math.min(Math.max(space.back + deep, APART.back), ROOM.back - APART.front) - ROOM.back;
    const [left, right] = [ROOM.x, ROOM.x + ROOM.columns * ROOM.cell];
    const spot = space.left + across;
    const away = Math.min(spot - left, right - spot);
    const power = shine.power * (way % 2 ? Math.min(Math.max(away / ROOMY, 0), 1) : 1);
    if (!power) return [];
    const side = way % 2 ? APART.side : 0;
    const x = Math.min(Math.max(spot, left + side), right - side) - CAMPER.size[0] / 2;
    return [{ ...shine, power, at: [x * M, (space.low + shine.at[1]) * M, z * M] }];
  });
  return glows.sort((a, b) => b.power - a.power);
}

/** 자리 표시가 가구 밖으로 나가는 폭, 텍셀. 바닥은 눕혀 보여 앞뒤로는 더 넓혀야 같은 굵기로 보인다 */
const RING = 2;
const RING_DEPTH = 4;

/** 가구가 차지하는 칸의 둘레. 바닥이나 받치는 가구의 위에 눕고, 벽에 거는 것은 벽에 붙는다. uv는 텍셀 */
export function outline(seats: readonly Seat[], layout: readonly Seat[]): BufferGeometry {
  const quads = new Quads();
  const [seat] = seats;
  const space = seat && spaceOf(seat, layout);
  if (space) {
    const wall = furnitureOf(seat.kind).on === 'wall';
    const [l, r] = [(space.left - RING) * M, (space.right + RING) * M];
    const [a, b] = wall ? [space.low, space.high] : [space.front, space.back];
    const at = (x: number, along: number): Vec =>
      wall ? [x, along * M, (0.5 - ROOM.back) * M] : [x, space.low * M + 0.004, (along - ROOM.back) * M];
    const deep = wall ? RING : RING_DEPTH;
    const out = wall ? -deep : deep;
    const [w, h] = [space.right - space.left + RING * 2, Math.abs(a - b) + deep * 2];
    quads.add(
      [at(l, a + out), at(r, a + out), at(r, b - out), at(l, b - out)],
      [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ],
    );
    // 셰이더가 가장자리를 알 수 있게 크기를 적는다
    const geometry = quads.build();
    const each = (values: readonly number[]) =>
      new Float32BufferAttribute(Array.from({ length: 6 }, () => values).flat(), values.length);
    geometry.setAttribute('span', each([w, h]));
    geometry.setAttribute('thick', each([wall ? 1 : 3]));
    return geometry;
  }
  const none = quads.build();
  none.setAttribute('span', new Float32BufferAttribute([], 2));
  none.setAttribute('thick', new Float32BufferAttribute([], 1));
  return none;
}
