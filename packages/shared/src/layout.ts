import { CAMPER } from './camper.ts';
import type { FurnitureKind, Seat, Turn } from './furniture.ts';
import { BACK_WINDOWS, FURNITURE, furnitureOf, ROOM } from './furniture.ts';
import { floorplan } from './home.ts';
import { FOOT, free } from './sim/ground.ts';
import type { Home } from './sim/move.ts';

/**
 * 가구 배치의 규칙. 서버가 판정하고, 화면은 놓기 전에 같은 함수로 미리 보인다.
 * 자리의 단위는 칸(8텍셀)이다. 바닥과 가구 위의 것은 row가 뒷벽에서 앞으로, 벽에 거는 것은 바닥에서 위로 센다
 */

/** 놓여 있는 가구 하나 */
export interface Piece extends Seat {
  readonly id: number;
}

/** 놓지 못하는 까닭. room: 자리가 아니다, path: 문이나 다른 가구로 가는 길이 막힌다 */
export type Trouble = 'room' | 'path';

/** 가구에 관한 부탁의 답에 더 있는 까닭. person: 그 자리에 사람이 있다 */
export type Refusal = Trouble | 'person';

/** 차지하는 자리, 텍셀. x는 옆면 그림, y는 땅, z는 뒷벽에서 잰다 */
export interface Space {
  readonly left: number;
  readonly right: number;
  readonly low: number;
  readonly high: number;
  readonly back: number;
  readonly front: number;
}

/** 벽에 걸 수 있는 줄의 수 */
export const WALL_ROWS = 10;

/** 돌린 뒤에 차지하는 칸 */
export function footprint({ kind, turn = 0 }: Pick<Seat, 'kind' | 'turn'>): readonly [w: number, d: number] {
  const [w, d] = FURNITURE[kind].cells;
  return turn % 2 ? [d, w] : [w, d];
}

const covers = (under: Seat, over: Seat): boolean => {
  const [[w, d], [ow, od]] = [footprint(under), footprint(over)];
  return (
    over.column >= under.column &&
    over.column + ow <= under.column + w &&
    over.row >= under.row &&
    over.row + od <= under.row + d
  );
};

/** 가구 위의 것을 받치는 가구. 삐져나오면 받치지 못한다 */
export function support<S extends Seat>(seat: Seat, layout: readonly S[]): S | undefined {
  if (furnitureOf(seat.kind).on !== 'top') return undefined;
  return layout.find((under) => furnitureOf(under.kind).top !== undefined && covers(under, seat));
}

/** 이 가구 위에 놓인 것들. 함께 옮기고 함께 치운다 */
export const riders = <S extends Seat>(under: S, layout: readonly S[]): S[] =>
  layout.filter((over) => support(over, layout) === under);

/** 받치는 것이 없으면 undefined */
export function spaceOf(seat: Seat, layout: readonly Seat[]): Space | undefined {
  const { x, floor, cell } = ROOM;
  const { on, parts } = furnitureOf(seat.kind);
  const [w, d] = footprint(seat);
  const left = x + seat.column * cell;
  const right = left + w * cell;
  if (on === 'wall') {
    const low = floor + seat.row * cell;
    return { left, right, low, high: low + d * cell, back: 0, front: 4 };
  }
  const under = on === 'top' ? support(seat, layout) : undefined;
  if (on === 'top' && !under) return undefined;
  const low = floor + (under ? (furnitureOf(under.kind).top ?? 0) : 0);
  const tall = Math.max(...Object.values(parts).map(({ at, size }) => at[1] + size[1]));
  return { left, right, low, high: low + tall, back: seat.row * cell, front: (seat.row + d) * cell };
}

const overlap = (a: Space, b: Space): boolean =>
  a.left < b.right &&
  b.left < a.right &&
  a.low < b.high &&
  b.low < a.high &&
  a.back < b.front &&
  b.back < a.front;

const { floor: FLOOR, back: BACK } = ROOM;
/** 바퀴 덮개 */
const ARCHES: readonly Space[] = CAMPER.wheels.map((x) => ({
  ...{ left: x - 20, right: x + 20, low: FLOOR, high: 33 },
  ...{ back: BACK - 15, front: BACK },
}));
/** 벽에 걸 수 없는 자리: 창과 커튼, 부엌 선반 */
const WALLS: readonly Space[] = [
  ...Object.values(BACK_WINDOWS).map(({ x, y, w, h }) => ({
    ...{ left: x - 7, right: x + w + 7, low: y - 5, high: y + h + 3 },
    ...{ back: 0, front: 4 },
  })),
  { left: 106, right: 154, low: 81, high: 89, back: 0, front: 4 },
];

function fits(seat: Seat): boolean {
  const { on } = furnitureOf(seat.kind);
  const [w, d] = footprint(seat);
  const { column, row, turn = 0 } = seat;
  const rows = on === 'wall' ? WALL_ROWS : ROOM.rows;
  return (
    Number.isInteger(column) &&
    Number.isInteger(row) &&
    column >= 0 &&
    row >= 0 &&
    column + w <= ROOM.columns &&
    row + d <= rows &&
    (on !== 'wall' || turn === 0)
  );
}

/** 그 가구를 놓아 볼 만한 칸들. 겹치거나 길을 막는지는 `trouble`이 본다. 가구 위의 것은 받쳐 줄 곳만이다 */
export function spots(kind: FurnitureKind, turn: Turn, layout: readonly Seat[]): Required<Seat>[] {
  const found: Required<Seat>[] = [];
  for (let row = 0; row < Math.max(ROOM.rows, WALL_ROWS); row++)
    for (let column = 0; column < ROOM.columns; column++) {
      const seat = { kind, column, row, turn };
      if (fits(seat) && spaceOf(seat, layout)) found.push(seat);
    }
  return found;
}

/** 걸어 볼 자리의 간격, m. 가장 좁은 통로(앞뒤로 한 칸)의 여유 0.05m보다 촘촘하다 */
const STEP = 1 / 32;
/** 발에서 이만큼 안에 있으면 손이 닿는다, m */
const REACH = 0.45;

/** 문에서 걸어서 닿는 자리들 */
export class Walk {
  readonly #home: Pick<Home, 'ground' | 'door'>;
  readonly #seen = new Set<number>();
  readonly #spots: { readonly x: number; readonly z: number }[] = [];

  constructor(home: Pick<Home, 'ground' | 'door'>) {
    this.#home = home;
    const { ground, door } = home;
    if (!free(ground, door.x, door.inside)) return;
    const queue: [number, number][] = [[0, 0]];
    this.#seen.add(this.#key(0, 0));
    for (const [i, j] of queue) {
      this.#spots.push(this.#at(i, j));
      for (const [a, b] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ] as const) {
        const { x, z } = this.#at(a, b);
        if (this.#seen.has(this.#key(a, b)) || !free(ground, x, z)) continue;
        this.#seen.add(this.#key(a, b));
        queue.push([a, b]);
      }
    }
  }

  #key(i: number, j: number): number {
    return (i + 512) * 1024 + j + 512;
  }

  #at(i: number, j: number): { x: number; z: number } {
    const { door } = this.#home;
    return { x: door.x + i * STEP, z: door.inside + j * STEP };
  }

  /** 이 자리에 선 사람이 문까지 갈 수 있는지 */
  has(x: number, z: number): boolean {
    const { ground, door } = this.#home;
    if (!free(ground, x, z)) return false;
    const [i, j] = [Math.floor((x - door.x) / STEP), Math.floor((z - door.inside) / STEP)];
    return [0, 1].some((a) => [0, 1].some((b) => this.#seen.has(this.#key(i + a, j + b))));
  }

  /** 문 안쪽에서 문지방까지 곧게 나갈 수 있는지 */
  get leaves(): boolean {
    const { ground, door } = this.#home;
    const last = ground.bounds.front - FOOT.z - 1e-6;
    for (let z = door.inside; z < last; z += STEP) if (!free(ground, door.x, z)) return false;
    return free(ground, door.x, last);
  }

  /** 이 네모에 손이 닿는지 */
  touches({ left, right, back, front }: Home['ground']['bounds']): boolean {
    return this.#spots.some(
      ({ x, z }) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(back - z, 0, z - front)) < REACH,
    );
  }
}

/** 이 배치의 잘못된 점. 없으면 undefined */
export function trouble(layout: readonly Seat[]): Trouble | undefined {
  const spaces: Space[] = [];
  for (const seat of layout) {
    const space = fits(seat) && spaceOf(seat, layout);
    if (!space) return 'room';
    const fixed = furnitureOf(seat.kind).on === 'wall' ? WALLS : ARCHES;
    if ([...spaces, ...fixed].some((other) => overlap(space, other))) return 'room';
    spaces.push(space);
  }
  const plan = floorplan(layout, 0);
  const walk = new Walk(plan);
  const standing = layout.filter(({ kind }) => furnitureOf(kind).on === 'floor').length;
  // 앞의 것들은 가구이고 뒤는 바퀴 덮개다
  const reached = plan.ground.blocks.slice(0, standing).every((block) => walk.touches(block));
  return walk.leaves && reached ? undefined : 'path';
}

/** 가구의 앞이 보는 쪽으로 돌린 뒤의 자리. 위에서 보아 시계 방향이라, 한 번 돌리면 앞이 왼쪽을 본다 */
function carried(rider: Piece, from: Seat, to: Seat): Piece {
  let [column, row] = [rider.column - from.column, rider.row - from.row];
  let [[, deep], [w, d]] = [footprint(from), footprint(rider)];
  let wide = footprint(from)[0];
  const quarters = ((to.turn ?? 0) - (from.turn ?? 0) + 4) % 4;
  for (let i = 0; i < quarters; i++) {
    [column, row] = [deep - row - d, column];
    [w, d] = [d, w];
    [wide, deep] = [deep, wide];
  }
  const turn = (((rider.turn ?? 0) + quarters) % 4) as Turn;
  return { ...rider, column: to.column + column, row: to.row + row, turn };
}

/** 가구를 옮긴 배치. 위에 놓인 것도 따라간다. 없는 가구면 undefined */
export function moved(
  layout: readonly Piece[],
  id: number,
  to: Pick<Seat, 'column' | 'row' | 'turn'>,
): Piece[] | undefined {
  const from = layout.find((piece) => piece.id === id);
  if (!from) return undefined;
  const { column, row, turn = 0 } = to;
  const next = { ...from, column, row, turn };
  const along = new Set(riders(from, layout));
  return layout.map((piece) =>
    piece === from ? next : along.has(piece) ? carried(piece, from, next) : piece,
  );
}

/** 치울 것들: 가구와 그 위에 놓인 것 */
export function lifted(layout: readonly Piece[], id: number): Piece[] {
  const piece = layout.find((one) => one.id === id);
  return piece ? [piece, ...riders(piece, layout)] : [];
}

/** 상태에 적는 글 */
export const layoutCode = (layout: readonly Piece[]): string =>
  layout.map(({ id, kind, column, row, turn = 0 }) => [id, kind, column, row, turn].join('.')).join(' ');

/** 이 화면이 모르는 가구는 뺀다 */
export function layoutFrom(code: string): Piece[] {
  return code.split(' ').flatMap((one) => {
    const [id, kind = '', column, row, turn] = one.split('.');
    if (!isFurniture(kind)) return [];
    return [
      { id: Number(id), kind, column: Number(column), row: Number(row), turn: (Number(turn) % 4) as Turn },
    ];
  });
}

export const isFurniture = (kind: string): kind is FurnitureKind => Object.hasOwn(FURNITURE, kind);
