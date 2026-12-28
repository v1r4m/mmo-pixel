import { DEFAULT_LOOKS } from '@caravan/shared';
import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import type { Clip } from '../looks/sheet.ts';
import { createSign } from '../world/neon.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const EIGHTH = Math.PI / 4;
/** 외형, 자리, 방향(π/4 단위: 0 오른쪽, 2 앞, 4 왼쪽, 6 뒤), 동작 */
const CAST: readonly (readonly [look: number, x: number, z: number, way: number, clip: Clip])[] = [
  // 역광: 불 켜진 국숫집 앞
  [0, -8.2, 0.2, 2, 'idle'],
  [2, -6.9, 0.3, 1, 'idle'],
  [5, -5.6, 0.1, 0, 'walk'],
  [3, -4.2, 0.2, 2, 'idle'],
  // 순광: 이쪽의 가로등이 비춘다
  [1, -2.2, 0.2, 2, 'idle'],
  [4, -0.9, 0.5, 1, 'walk'],
  [0, 0.6, 0.1, 0, 'run'],
  [2, 2.2, 0.2, 6, 'idle'],
  // 네온 옆
  [3, 4.2, 0.2, 1, 'idle'],
  [4, 5.5, 0.3, 2, 'idle'],
  [1, 6.9, 0.1, 4, 'walk'],
  [5, 8.3, 0.2, 5, 'walk'],
];
/** 한 바퀴 도는 시간, 초 */
const PERIOD: Record<Clip, number> = {
  idle: 3.6,
  walk: 1,
  run: 0.68,
  sit: 3.6,
  lie: 3.6,
  lean: 3.6,
  recline: 3.6,
};

/** 인물 견본: 역광, 순광, 네온 옆. 제자리에서 움직인다 */
export async function createPeople(params: Params): Promise<Stage> {
  const set = await StageSet.load(
    ['paver', 'concrete', 'brick', 'wood', 'glass', 'shutter'] as const,
    params,
  );
  set.floor('paver', 40, 14, 0, 0, 15.4);
  set.put('paver', 40, 0.16, 7, 0, -0.16, 1.4);
  set.put('glass', 4.2, 3.1, 0.3, -6.2, 0, -2.2);
  set.put('wood', 2.7, 3.1, 1, -9.6, 0, -2);
  set.put('wood', 1.7, 3.1, 1, -3.7, 0, -2);
  set.put('wood', 9, 4, 2, -7.5, 3.1, -1.9);
  // 가운데는 골목만큼 물러나 있다
  set.put('brick', 7, 7, 2, 0, 0, -4.2);
  set.put('concrete', 0.5, 7, 3, 2.9, 0, -1.8);
  set.put('concrete', 0.5, 7, 3, -2.9, 0, -1.8);
  // 앞쪽의 기둥 둘
  set.put('concrete', 0.45, 9, 0.45, -7.5, -0.2, 5.6);
  set.put('concrete', 0.45, 9, 0.45, 7.6, -0.2, 5.6);
  set.put('shutter', 9, 2.8, 2, 7.5, 0, -2);
  set.put('concrete', 9, 4.2, 2, 7.5, 2.8, -1.8);

  // 창에서 나온 빛이 사람의 그림자를 이쪽으로 늘인다
  set.lamp(
    0xffc880,
    [1.6, 0.1, 0.12],
    [-6.2, 3.02, -1.75],
    new Lamp(0xffb35c, 48, 10, true),
    [0, -0.27, 0.55],
  );
  // 순광의 가로등
  set.steel(0.12, 4.3, 0.12, [1.4, 2.15, 1.8]);
  set.steel(0.3, 0.5, 0.3, [1.4, 0.25, 1.8]);
  set.steel(0.2, 0.08, 0.2, [1.4, 1.4, 1.8]);
  set.steel(0.2, 0.08, 0.2, [1.4, 3.6, 1.8]);
  set.steel(0.9, 0.12, 0.3, [1.1, 4.3, 1.9]);
  set.lamp(0xffd8a8, [0.6, 0.08, 0.2], [0.95, 4.2, 1.95], new Lamp(0xffd0a0, 36, 6.5), [-0.15, -0.5, 0.35]);

  const sign = await createSign('rest', params.seed, set.air.ambient);
  sign.object.position.set(6.2, 1.9, -1.1);
  set.scene.add(sign.object);
  set.light(new Lamp(0xff2d86, 12, 6), [6.2, 1.9, -0.5]);
  // 우비의 빛나는 밑단이 발치를 비춘다
  for (const [look, x, z] of CAST)
    if (look === 4) set.light(new Lamp(0x2fd8e0, 0.14, 1.4), [x, 0.3, z + 0.12]);

  const bank = new LookBank(8);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  // 견본은 같은 조건에서 같은 그림이어야 하므로 다 구울 때까지 기다린다
  await Promise.all(worn.map(({ ready }) => ready));
  console.info(`외형 굽기 ms: ${bank.bakedMs.map((ms) => ms.toFixed(0)).join(' ')}`);
  const cast = CAST.flatMap(([look, x, z, way, clip]): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y: 0, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const people = new People(bank, cast.length);
  set.scene.add(people.object);
  return set.finish({ x: 0, y: 1.5, z: 0.2 }, -1, (t) => {
    sign.update(t);
    cast.forEach((person, i) => {
      person.phase = t / PERIOD[person.clip] + i * 0.37;
    });
    people.update(cast);
  });
}
