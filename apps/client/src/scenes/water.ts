import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import { DEFAULT_LOOKS } from '../looks/wardrobe.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['noodle', -5.6, 4.3, -1.1],
  ['inn', 3.4, 4.2, -0.9],
  ['pharmacy', 8.0, 4.2, -1.0],
  ['moon', -1.1, 4.5, -5.6],
  ['fish', 0.9, 3.6, -14],
];

const CURB = 0.16;
const EIGHTH = Math.PI / 4;
/** 주인공은 웅덩이 가장자리에서 물에 비친 간판을 내려다본다 */
const CAST = [
  { look: 2, x: 0.625, y: 0, z: 2.1, way: 2, clip: 'idle' },
  { look: 0, x: -5.0, y: CURB, z: 0.0, way: 1, clip: 'idle' },
  { look: 4, x: 1.0, y: CURB, z: -4.6, way: 2, clip: 'walk' },
] as const;

/** 물 견본: 비가 그친 네거리. 웅덩이, 젖은 돌, 널다리, 물에 비친 간판과 사람 */
export async function createWater(params: Params): Promise<Stage> {
  const set = await StageSet.load(
    ['asphalt', 'paver', 'concrete', 'brick', 'wood', 'glass', 'shutter', 'wall-tile', 'rust-plate'] as const,
    params,
    {
      y: 0,
      puddles: [
        { x: 2.2, z: 3.4, w: 4.6, d: 1.7 },
        { x: -5.6, z: 2.9, w: 2.6, d: 0.9 },
        { x: -1.6, z: 5.6, w: 3, d: 0.9 },
        { x: 0.6, z: -3.2, w: 1.1, d: 1.2 },
      ],
      drops: params.weather === 'rain' ? 0.95 : 0.12,
    },
  );
  set.floor('asphalt', 44, 14, 0, 0, 14.5);
  set.put('paver', 44, CURB, 24, 0, 0, 0.5);

  // 왼쪽: 국숫집
  set.put('wall-tile', 4, 3, 5, -10.6, CURB, -1.5);
  set.put('glass', 5, 3, 0.3, -6.1, CURB, -1.75);
  set.put('concrete', 1, 3, 5, -3.1, CURB, -1.4);
  set.put('concrete', 10.4, 0.25, 5, -7.6, 3.1, -1.3);
  set.put('wood', 10, 8, 5, -7.7, 3.35, -1.6);
  // 오른쪽: 여관과 약방
  set.put('concrete', 1.8, 3, 5, 3.4, CURB, -1.4);
  set.put('shutter', 8, 2.7, 5, 8.3, CURB, -1.6);
  set.put('concrete', 10.2, 0.25, 5, 7.6, 2.9, -1.2);
  set.put('brick', 10, 8, 5, 7.6, 3.15, -1.5);
  // 골목
  set.put('rust-plate', 3, 9, 5, -3.4, CURB, -6);
  set.put('brick', 3, 10, 6, 3.5, CURB, -7.5);
  set.put('concrete', 16, 18, 3, 0, CURB, -14.6);

  // 물 위에 놓은 널다리와 벽돌 받침
  for (const [x, z] of [
    [3.0, 3.0],
    [4.6, 3.3],
    [6.2, 3.1],
  ] as const) {
    set.put('wood', 1.5, 0.07, 0.55, x, 0.1, z);
    set.put('concrete', 0.2, 0.1, 0.4, x - 0.5, 0, z - 0.08);
    set.put('concrete', 0.2, 0.1, 0.4, x + 0.5, 0, z - 0.08);
  }
  // 앞의 실루엣
  set.steel(0.14, 12, 0.14, [-8.3, 5.5, 6.6]);
  set.steel(1.8, 0.1, 0.1, [-8.3, 8.6, 6.6]);
  set.wire(26, [0, 8.85, 6.6], 0.12);
  set.wire(26, [0, 8.6, 6.6], 0.12);

  set.lamp(
    0xffb35c,
    [0.4, 0.08, 0.2],
    [-6.2, 2.75, -1.1],
    new Lamp(0xffa04a, 22, 10, true),
    [-0.9, -0.3, 0.45],
  );
  set.steel(0.5, 0.08, 0.3, [1.8, 3.5, -7.3]);
  set.lamp(0xffd0a0, [0.3, 0.06, 0.18], [1.8, 3.43, -7.3], new Lamp(0xffb070, 14, 7), [-0.3, -0.4, 0.4]);

  const signs = await Promise.all(
    SIGNS.map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, params.seed * 31 + i, set.air.ambient);
      sign.object.position.set(x, y, z);
      set.scene.add(mirrored(sign.object));
      return sign;
    }),
  );

  const bank = new LookBank(8);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  await Promise.all(worn.map(({ ready }) => ready));
  const cast = CAST.flatMap(({ look, x, y, z, way, clip }): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const people = new People(bank, cast.length);
  set.scene.add(mirrored(people.object));
  return set.finish({ x: 0, y: 3, z: 2.1 }, -2, (t) => {
    for (const sign of signs) sign.update(t);
    cast.forEach((person, i) => {
      person.phase = t / (person.clip === 'walk' ? 1 : 3.6) + i * 0.37;
    });
    people.update(cast);
  });
}
