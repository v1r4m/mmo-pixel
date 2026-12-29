import { describe, expect, it } from 'vitest';
import type { Ground, Mover, Place, Polygon, Steer } from '../src/index.ts';
import {
  advance,
  bodyOf,
  commandOf,
  createRng,
  FOOT,
  free,
  INDOORS,
  moverOf,
  ROLL,
  SPEED,
  standing,
  step,
  TICK_RATE,
} from '../src/index.ts';

const DT = 1 / TICK_RATE;
const go = (x: number, z: number, roll = false, fast = false): Steer => ({ x, z, fast, roll });
const open: Place = {
  street: { bounds: { left: -50, right: 50, back: -50, front: 50 }, blocks: [] },
};

/** 두 점을 잇는 얇은 벽 */
function plank(
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
  thick: number,
): Polygon {
  const length = Math.hypot(bx - ax, bz - az);
  const [nx, nz] = [((bz - az) / length) * (thick / 2), ((ax - bx) / length) * (thick / 2)];
  return [
    [ax + nx, az + nz],
    [bx + nx, bz + nz],
    [bx - nx, bz - nz],
    [ax - nx, az - nz],
  ];
}

const SIDES = 7;
const RADIUS = 3;
const corner = (i: number, turn: number): readonly [number, number] => [
  Math.cos(turn + (i / SIDES) * Math.PI * 2) * RADIUS,
  Math.sin(turn + (i / SIDES) * Math.PI * 2) * RADIUS,
];

/** 1cm 두께의 벽으로 두른 칠각형 방. 안에는 아무렇게나 놓인 상자와 비스듬한 돌이 있다 */
function room(rng: () => number): { place: Place; turn: number } {
  const turn = rng() * Math.PI;
  const walls: Polygon[] = Array.from({ length: SIDES }, (_, i) =>
    plank(corner(i, turn), corner(i + 1, turn), 0.01),
  );
  const away = (): number => (rng() < 0.5 ? -1 : 1) * (0.8 + rng() * 1.2);
  for (let i = 0; i < 4; i++) {
    const [x, z, r, spin] = [away(), away(), 0.1 + rng() * 0.3, rng() * Math.PI];
    walls.push([0, 1, 2].map((k) => [x + Math.cos(spin + k * 2.1) * r, z + Math.sin(spin + k * 2.1) * r]));
  }
  const blocks = Array.from({ length: 3 }, () => {
    const [x, z] = [away(), away()];
    return { left: x, right: x + 0.02 + rng() * 0.4, back: z, front: z + 0.02 + rng() * 0.4 };
  });
  return { place: { street: { ...open.street, blocks, walls } }, turn };
}

/** 발의 네 귀퉁이가 모두 방 안인지. 이동 코드와 다른 방법으로 잰다 */
const enclosed = ({ x, z }: Mover, turn: number): boolean =>
  [-1, 1].every((sx) =>
    [-1, 1].every((sz) =>
      Array.from({ length: SIDES }, (_, i) => {
        const [[ax, az], [bx, bz]] = [corner(i, turn), corner(i + 1, turn)];
        return (bx - ax) * (z + sz * FOOT.z - az) - (bz - az) * (x + sx * FOOT.x - ax) > 0;
      }).every(Boolean),
    ),
  );

function randomSteer(rng: () => number): Steer {
  const way = rng() * Math.PI * 2;
  return rng() < 0.1 ? go(0, 0, rng() < 0.5) : go(Math.cos(way), Math.sin(way), rng() < 0.3, rng() < 0.2);
}

describe('무작위 입력', () => {
  it('방 20곳에서 1만 틱씩 달리고 굴러도 벽을 뚫지 않는다', () => {
    let rolls = 0;
    for (let seed = 0; seed < 20; seed++) {
      const rng = createRng(seed);
      const { place, turn } = room(rng);
      let mover = standing(0, 0, 0);
      let steer = go(0, 0);
      let [bad, travelled] = [0, 0];
      for (let i = 0; i < 10_000; i++) {
        // 한 방향으로 오래 밀어야 벽에 파고들 기회가 생긴다
        if (i % 8 === 0) steer = randomSteer(rng);
        const next = step(mover, steer, DT, place);
        if (next.gait === 'roll' && mover.gait !== 'roll') rolls++;
        travelled += Math.hypot(next.x - mover.x, next.z - mover.z);
        mover = next;
        if (!free(place.street, mover.x, mover.z) || !enclosed(mover, turn)) bad++;
      }
      expect(bad, `방 ${seed}`).toBe(0);
      // 어딘가에 끼어 서 있기만 해도 통과하는 시험이 되지 않게 한다. 막힘없이 달리면 1650m다
      expect(travelled, `방 ${seed}`).toBeGreaterThan(800);
    }
    expect(rolls).toBeGreaterThan(1000);
  });

  it('같은 입력을 다시 돌리면 마지막 비트까지 같다', () => {
    const run = (): string => {
      const rng = createRng(99);
      const { place } = room(rng);
      let mover = standing(0, 0, 0);
      const path: unknown[] = [];
      for (let i = 0; i < 10_000; i++) {
        mover = step(mover, randomSteer(rng), DT, place);
        path.push(mover);
      }
      return JSON.stringify(path);
    };
    expect(run()).toBe(run());
  });

  it('중간 상태를 보냈다가 받아 이어도 같다', () => {
    const rng = createRng(5);
    const { place } = room(rng);
    let [a, b] = [standing(0, 0, 0), standing(0, 0, 0)];
    for (let i = 0; i < 2000; i++) {
      const steer = randomSteer(rng);
      a = step(a, steer, DT, place);
      b = step(JSON.parse(JSON.stringify(b)), steer, DT, place);
    }
    expect(b).toEqual(a);
  });
});

describe('구르기', () => {
  const roll = (dt: number): { far: number; time: number } => {
    let mover = step(standing(0, 0, 0), go(1, 0, true), dt, open);
    let time = dt;
    for (; mover.roll; time += dt) mover = step(mover, go(0, 0), dt, open);
    return { far: mover.x, time };
  };

  it('프레임 길이와 상관없이 같은 거리를 구른다', () => {
    for (const dt of [1 / 144, 1 / 60, DT, 0.1]) {
      const { far, time } = roll(dt);
      expect(far).toBeCloseTo(ROLL.speed * ROLL.time);
      expect(Math.abs(time - ROLL.time)).toBeLessThan(dt + 1e-9);
    }
  });

  it('구르는 동안에는 방향을 바꾸지 못한다', () => {
    let mover = step(standing(0, 0, 0), go(1, 0, true), DT, open);
    while (mover.roll) mover = step(mover, go(0, 1), DT, open);
    expect(mover.z).toBeCloseTo(0);
  });

  it('누르고 있어도 한 번만 구르고, 쉬는 동안에는 다시 눌러도 구르지 않는다', () => {
    const starts = (press: (i: number) => boolean): number[] => {
      let mover = standing(0, 0, 0);
      const at: number[] = [];
      for (let i = 0; i < 40; i++) {
        const next = step(mover, go(1, 0, press(i)), DT, open);
        if (next.roll && !mover.roll) at.push(i);
        mover = next;
      }
      return at;
    };
    expect(starts(() => true)).toEqual([0]);
    const mashed = starts((i) => i % 2 === 0);
    expect(mashed.length).toBeGreaterThan(1);
    const [first = 0, second = 0] = mashed;
    expect((second - first) * DT).toBeGreaterThanOrEqual(ROLL.time + ROLL.rest - 1e-9);
  });

  it('서 있을 때는 보던 쪽으로 구르고, 집 안에서는 구르지 않는다', () => {
    const mover = step(standing(0, 0, Math.PI), go(0, 0, true), DT, open);
    expect(mover.x).toBeLessThan(-0.2);
    const indoors = step(standing(0, 0, 0, 0.5, 1, 'h'), go(1, 0, true), DT, {
      ...open,
      homes: [
        {
          id: 'h',
          ground: open.street,
          door: { x: 9, half: 0.5, outside: 0.5, inside: -0.75, floor: 0.5 },
        },
      ],
    });
    expect(indoors.gait).toBe('walk');
  });
});

describe('벽', () => {
  const slope: Ground = {
    ...open.street,
    walls: [
      [
        [1, -5],
        [6, 0],
        [6, -5],
      ],
    ],
  };

  it('비스듬한 벽을 밀면 벽을 따라 미끄러진다', () => {
    let mover = standing(0.5, -4.5, 0);
    for (let i = 0; i < 40; i++) mover = step(mover, go(1, 0), DT, { street: slope });
    expect(mover.x).toBeGreaterThan(3);
    expect(mover.z).toBeGreaterThan(-2.5);
    expect(mover.gait).toBe('walk');
  });

  it('비스듬한 벽을 정면으로 밀면 선다', () => {
    let mover = standing(2, -2, 0);
    for (let i = 0; i < 40; i++) mover = step(mover, go(1, -1), DT, { street: slope });
    expect(mover.gait).toBe('idle');
  });
});

it('대각선으로 가도 더 빠르지 않고, 잘못된 입력에는 서 있는다', () => {
  const far = (steer: Steer): number => {
    const { x, z } = step(standing(0, 0, 0), steer, 1, open);
    return Math.hypot(x, z);
  };
  expect(far(go(1, 1))).toBeCloseTo(SPEED.walk);
  expect(far(go(1000, 0))).toBeCloseTo(SPEED.walk);
  expect(far(go(1, 1, false, true))).toBeCloseTo(SPEED.run);
  const { NaN: nan, POSITIVE_INFINITY: inf } = Number;
  for (const steer of [go(nan, 1), go(inf, 0), go(inf, inf), go(0, 0)]) expect(far(steer)).toBe(0);
  expect(free(open.street, nan, 0)).toBe(false);
});

it('평소에는 걷고 누르는 동안 달린다. 차 안에서는 둘 다 느리다', () => {
  const room = {
    id: 'h',
    ground: open.street,
    door: { x: 9, half: 0.5, outside: 0.5, inside: -4, floor: 0 },
  };
  const place = { ...open, homes: [room] };
  for (const fast of [false, true]) {
    const gait = fast ? 'run' : 'walk';
    const out = step(standing(0, 0, 0), go(1, 0, false, fast), 0.1, place);
    const inn = step(standing(0, 0, 0, 0, 1, 'h'), go(1, 0, false, fast), 0.1, place);
    expect([out.gait, inn.gait]).toEqual([gait, gait]);
    expect(out.x).toBeCloseTo(SPEED[gait] / 10);
    expect(inn.x).toBeCloseTo(INDOORS[gait] / 10);
  }
  expect(SPEED.run).toBeGreaterThan(SPEED.walk);
});

it('주고받는 몸(Body)으로 셈해도 이동 결과가 같다: 문을 지나고 구르는 도중까지', () => {
  const place = {
    street: { bounds: { left: -6, right: 6, back: 0, front: 6 }, blocks: [] },
    homes: [
      {
        id: 'h',
        ground: { bounds: { left: -2, right: 2, back: -3, front: -0.2 }, blocks: [] },
        door: { x: 0, half: 0.5, outside: 0.5, inside: -0.75, floor: 0.5 },
      },
    ],
  };
  const rng = createRng(31);
  const pick = (): number => Math.floor(rng() * 3) - 1;
  let mover = standing(0, 1, 0);
  const body = bodyOf(mover);
  const met = new Set<string>();
  let steer = { x: 0, z: 0, fast: false, roll: false };
  for (let i = 0; i < 5000; i++) {
    if (i % 7 === 0) steer = { x: pick(), z: pick(), fast: rng() < 0.2, roll: rng() < 0.3 };
    mover = step(mover, steer, DT, place);
    advance(body, commandOf(steer), DT, place);
    expect(moverOf(body)).toEqual(mover);
    met.add(mover.passing ? 'door' : mover.within === 1 ? 'home' : mover.gait);
  }
  expect([...met].sort()).toEqual(['door', 'home', 'idle', 'roll', 'run', 'walk']);
});

it('문을 다 지나면 들어간 정도가 정확히 0이나 1이다: 틱의 길이가 들쭉날쭉해도', () => {
  const door = { x: 0, half: 0.5, outside: 0.5, inside: -0.75, floor: 0.5 };
  const place = {
    street: { bounds: { left: -6, right: 6, back: 0, front: 6 }, blocks: [] },
    homes: [{ id: 'h', ground: { bounds: { left: -2, right: 2, back: -3, front: -0.2 }, blocks: [] }, door }],
  };
  const rng = createRng(5);
  let mover = standing(0, 0.5, 0);
  let passed = 0;
  let way = -1;
  const rest = new Set<number>();
  for (let i = 0; i < 200_000; i++) {
    const was = mover.passing;
    // 브라우저의 시계는 0.1ms 단위라 지나는 시간이 0.4초에 딱 맞아떨어지곤 한다
    const dt = (40 + Math.floor(rng() * 200)) / 10_000;
    mover = step(mover, { x: 0, z: way, fast: false }, dt, place);
    if (mover.passing) continue;
    rest.add(mover.within);
    if (was) {
      passed++;
      way = -way;
    }
  }
  expect(passed).toBeGreaterThan(1000);
  expect([...rest].sort()).toEqual([0, 1]);
});

it('집이 여럿이면 저마다의 문으로 그 집에 들어가고, 있던 집이 떠나면 길에 선다', () => {
  const homes = [-3, 3].map((x) => ({
    id: `집${x}`,
    ground: { bounds: { left: x - 1, right: x + 1, back: -3, front: -0.2 }, blocks: [] },
    door: { x, half: 0.5, outside: 0.5, inside: -0.75, floor: 0.5 },
  }));
  const street = { bounds: { left: -6, right: 6, back: 0, front: 6 }, blocks: [] };
  const into = (x: number, open: typeof homes): Mover => {
    let mover = standing(x, 0.6, 0);
    for (let i = 0; i < 40; i++) mover = step(mover, go(0, -1), DT, { street, homes: open });
    return mover;
  };
  for (const x of [-3, 3]) expect(into(x, homes)).toMatchObject({ home: `집${x}`, within: 1 });
  // 열리지 않는 문은 벽이다
  expect(into(3, homes.slice(0, 1))).toMatchObject({ home: '', within: 0 });
  const inside = into(-3, homes);
  expect(step(inside, go(0, 0), DT, { street, homes: [] })).toMatchObject({ home: '', within: 0, y: 0 });
  let out = inside;
  for (let i = 0; i < 40; i++) out = step(out, go(0, 1), DT, { street, homes });
  expect(out).toMatchObject({ home: '', within: 0 });
});
