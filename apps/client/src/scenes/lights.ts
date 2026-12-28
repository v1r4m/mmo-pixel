import { DEFAULT_LOOKS } from '@caravan/shared';
import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import type { Clip } from '../looks/sheet.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

/** 골목 안쪽으로 갈수록 뒤에 있다. */
const SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['inn', -3.95, 5.2, -0.4],
  ['noodle', 6.3, 4.6, -0.7],
  ['open', 8.6, 2.0, -0.75],
  ['moon', -1.9, 3.3, -6.4],
  ['pharmacy', 1.9, 5.4, -9.4],
  ['radio', -1.6, 6.4, -12.4],
  ['fish', 0.5, 4.3, -21.6],
  ['repair', -7.0, 3.9, -0.5],
];

const EIGHTH = Math.PI / 4;
const CAST: readonly (readonly [look: number, x: number, z: number, way: number, clip: Clip])[] = [
  // 주인공: 국숫집 창 앞에 멈춰 섰다
  [2, 4.3, 0.6, 1, 'idle'],
  [4, -0.5, -5.2, 2, 'walk'],
  [0, 0.9, -11.5, 6, 'walk'],
  [1, -7.4, 0.3, 1, 'idle'],
];
const PERIOD: Record<Clip, number> = {
  idle: 3.6,
  walk: 1,
  run: 0.68,
  sit: 3.6,
  lie: 3.6,
  lean: 3.6,
  recline: 3.6,
};

/** 조명 견본: 골목으로 난 상가 모퉁이. 달빛, 창 하나, 간판, 깊어지는 안개를 함께 본다 */
export async function createLights(params: Params): Promise<Stage> {
  const set = await StageSet.load(
    [
      'asphalt',
      'paver',
      'concrete',
      'brick',
      'wood',
      'glass',
      'shutter',
      'wall-tile',
      'corrugated',
      'rust-plate',
    ] as const,
    params,
  );
  // 바닥: 앞의 차도, 상가 앞 인도, 골목
  set.floor('asphalt', 44, 14, 0, -0.16, 18);
  set.put('paver', 44, 0.16, 5.5, 0, -0.16, 4);
  set.floor('paver', 12, 26, 0, 0, -1.5);

  // 왼쪽 앞: 여관
  set.put('shutter', 5.2, 2.7, 1, -8.4, 0, -1.1);
  set.put('concrete', 2.6, 2.9, 5, -4.6, 0, -0.9);
  set.put('concrete', 8.6, 0.25, 5, -7.5, 2.9, -0.7);
  set.put('brick', 8.2, 8, 5, -7.4, 3.15, -1);
  // 오른쪽 앞: 국숫집
  set.put('wall-tile', 1.4, 3, 5, 3.4, 0, -1);
  set.put('glass', 4, 3, 0.3, 6.1, 0, -1.3);
  set.put('wall-tile', 5, 3, 5, 10.6, 0, -1);
  set.put('concrete', 10.4, 0.25, 5, 7.8, 3, -0.8);
  set.put('wood', 10, 8, 5, 7.7, 3.25, -1.1);
  // 2층의 불 켜진 창
  set.put('concrete', 2.3, 1.9, 0.2, 9.9, 5.9, -0.95);
  set.put('glass', 1.9, 1.5, 0.1, 9.9, 6.1, -0.92);
  // 골목: 서로 다른 깊이로 튀어나온 옆 건물
  set.put('wall-tile', 3, 5.2, 4, -3.3, 0, -6.8);
  set.put('corrugated', 4, 4, 4, -3.9, 5.2, -7);
  set.put('concrete', 3.4, 9, 5, 3.7, 0, -9.8);
  set.put('rust-plate', 3.6, 9, 5, -3.2, 0, -12.8);
  set.put('brick', 4, 10, 6, 3.4, 0, -16);
  set.put('concrete', 16, 12, 3, 0, 0, -22);
  // 앞의 실루엣: 기둥과 전선
  set.put('concrete', 0.45, 12, 0.45, 8.1, -0.2, 4.8);
  set.put('rust-plate', 0.7, 0.9, 0.35, 8.1, 4, 5.1);
  set.steel(0.8, 0.06, 0.45, [8.1, 4.93, 4.95]);
  set.steel(0.06, 3.2, 0.06, [7.8, 6.4, 4.85]);
  set.steel(2.2, 0.12, 0.12, [8.1, 8.4, 4.7]);
  set.wire(24, [0, 9.05, 4.6], 0.12);
  set.wire(24, [0, 8.7, 4.6], 0.12);

  // 국숫집 안의 등. 이 장면에서 가장 따뜻하고, 사람의 그림자를 길로 늘인다
  for (const x of [5.2, 7]) {
    set.steel(0.04, 0.3, 0.04, [x, 2.88, -0.55]);
    set.steel(0.44, 0.1, 0.3, [x, 2.7, -0.55]);
  }
  set.lamp(
    0xffb35c,
    [0.3, 0.08, 0.2],
    [5.2, 2.61, -0.55],
    new Lamp(0xffa04a, 24, 10, true),
    [0.9, -0.35, 0.45],
  );
  set.lamp(0xffb35c, [0.3, 0.08, 0.2], [7, 2.61, -0.55]);
  // 골목의 갓등
  set.steel(0.5, 0.08, 0.3, [2.2, 3.4, -9.6]);
  set.lamp(0xffd0a0, [0.3, 0.06, 0.18], [2.2, 3.33, -9.6], new Lamp(0xffb070, 14, 7), [-0.3, -0.4, 0.4]);
  set.steel(0.5, 0.08, 0.3, [-1.9, 2.9, -12.6]);
  set.lamp(0xffd0a0, [0.3, 0.06, 0.18], [-1.9, 2.83, -12.6], new Lamp(0xffb070, 10, 6), [0.3, -0.4, 0.4]);

  const signs = await Promise.all(
    SIGNS.map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, params.seed * 31 + i, set.air.ambient);
      sign.object.position.set(x, y, z);
      set.scene.add(sign.object);
      return sign;
    }),
  );
  for (const [look, x, z] of CAST)
    if (look === 4) set.light(new Lamp(0x2fd8e0, 0.5, 1.8), [x, 0.3, z + 0.12]);

  const bank = new LookBank(8);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  await Promise.all(worn.map(({ ready }) => ready));
  const cast = CAST.flatMap(([look, x, z, way, clip]): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y: 0, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const people = new People(bank, cast.length);
  set.scene.add(people.object);
  return set.finish({ x: 0.8, y: 3.6, z: 0 }, -1.5, (t) => {
    for (const sign of signs) sign.update(t);
    cast.forEach((person, i) => {
      person.phase = t / PERIOD[person.clip] + i * 0.37;
    });
    people.update(cast);
  });
}
