import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import { DEFAULT_LOOKS } from '../looks/wardrobe.ts';
import { createDrone } from '../world/drone.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { createSkyline } from '../world/skyline.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['moon', -5.6, 4.6, -0.2],

  ['repair', 8.2, 3.7, -0.5],
];

const CURB = 0.16;
const EIGHTH = Math.PI / 4;
/** 주인공은 난간 앞에서 도시를 내려다본다 */
const CAST = [
  { look: 2, x: 0.9, y: CURB, z: 0, way: 6, clip: 'idle' },
  { look: 4, x: -3.2, y: CURB, z: 0.5, way: 0, clip: 'walk' },
] as const;

/** 날씨와 원경 견본: 도시가 내려다보이는 난간. 비, 김, 전선, 원경 5겹, 배달 드론 */
export async function createOverlook(params: Params): Promise<Stage> {
  const set = await StageSet.load(
    [
      'asphalt',
      'paver',
      'concrete',
      'brick',
      'wood',
      'glass',
      'shutter',
      'corrugated',
      'rust-plate',
    ] as const,
    params,
    {
      y: 0,
      puddles: [
        { x: 1.6, z: 2.6, w: 3.6, d: 0.8 },
        { x: -5.4, z: 2.4, w: 2, d: 0.6 },
        { x: 2.6, z: -0.7, w: 1.5, d: 0.45 },
      ],
      drops: params.weather === 'rain' ? 0.95 : 0.12,
    },
  );
  set.floor('asphalt', 44, 14, 0, 0, 15.2);
  set.put('paver', 44, CURB, 3.3, 0, 0, 1.2);
  // 낭떠러지 끝의 턱과 난간
  set.put('concrete', 11.4, 0.34, 0.4, 0.5, CURB, -1.75);
  for (let x = -4.6; x <= 5.8; x += 1.3) set.steel(0.07, 0.8, 0.07, [x, CURB + 0.7, -1.95]);
  for (const y of [0.72, 1.24]) set.steel(11.2, 0.06, 0.06, [0.6, CURB + y, -1.95]);

  // 왼쪽: 다방. 지붕 위에 물탱크와 배기구
  set.put('glass', 3.4, 2.9, 0.3, -7.4, CURB, -0.75);
  set.put('concrete', 1.1, 2.9, 4, -5.2, CURB, -0.6);
  set.put('wood', 4, 2.9, 4, -11, CURB, -0.7);
  set.put('concrete', 9, 0.25, 4, -9.1, 3.05, -0.45);
  set.put('brick', 8.6, 2.3, 4, -9.2, 3.3, -0.8);
  set.put('concrete', 8.8, 0.3, 0.3, -9.2, 5.6, -0.7);
  set.put('rust-plate', 1.5, 1.6, 1.4, -7, 6.1, -2.4);
  for (const x of [-7.6, -6.4]) set.steel(0.08, 0.6, 0.08, [x, 5.85, -2.5]);
  set.steel(0.34, 0.9, 0.34, [-5.6, 6, -1.6]);
  set.steel(0.56, 0.1, 0.5, [-5.6, 6.5, -1.6]);
  // 먼 전선을 묶은 기둥
  set.steel(0.1, 1.5, 0.1, [-5.72, 6.4, -2.2]);
  set.steel(0.3, 0.08, 0.1, [-5.72, 7.08, -2.2]);

  // 오른쪽: 문 닫은 수리점과 그 뒤로 한 층 높은 창고
  set.put('shutter', 5, 2.6, 4, 9, CURB, -0.9);
  set.put('concrete', 0.8, 2.8, 4, 6.2, CURB, -0.7);
  set.put('concrete', 6.4, 0.25, 4, 9, 2.85, -0.6);
  set.put('corrugated', 6, 1.7, 3.6, 9, 3.1, -1);
  set.put('corrugated', 4.8, 3.4, 3, 9.2, 4.8, -3);
  set.put('rust-plate', 0.9, 0.7, 0.5, 6.8, 4.8, -1.4);
  set.put('concrete', 2.1, 1.5, 0.1, 9.2, 5.8, -2.95);
  set.put('glass', 1.8, 1.2, 0.1, 9.2, 5.95, -2.9);
  set.steel(0.24, 2.6, 0.24, [6.5, 5.7, -2.2]);
  set.steel(0.4, 0.1, 0.4, [6.5, 7.05, -2.2]);
  // 맨홀
  set.steel(0.8, 0.03, 0.42, [3.55, 0.01, 2]);

  // 난간 옆 가로등. 주인공을 비춘다
  set.steel(0.1, 3.6, 0.1, [2.5, CURB + 1.8, -1.35]);
  set.steel(0.24, 0.4, 0.24, [2.5, CURB + 0.2, -1.35]);
  set.steel(0.9, 0.08, 0.2, [2.15, CURB + 3.62, -1.3]);
  set.lamp(
    0xffd8a0,
    [0.42, 0.07, 0.16],
    [1.95, CURB + 3.54, -1.25],
    new Lamp(0xffb870, 15, 8),
    [-0.3, -0.8, 1.1],
  );
  set.lamp(0xffb35c, [0.4, 0.08, 0.2], [-7.2, 2.7, -0.2], new Lamp(0xffa04a, 12, 9, true), [0.5, -0.3, 0.45]);

  // 가까운 전선은 화면 위를 가로지르고, 먼 것은 두 건물 사이에 늘어진다
  set.put('concrete', 0.4, 12, 0.4, -6.75, -0.2, 5.8);
  set.put('rust-plate', 0.6, 0.8, 0.3, -6.75, 4.2, 6);
  set.steel(1.6, 0.1, 0.1, [-6.75, 7.4, 5.6]);
  set.wire(30, [7, 8.5, 2.4], 1.25);
  set.wire(30, [7, 8.25, 2.4], 1.45);
  set.wire(12.3, [0.4, 7.05, -2.2], 1);
  set.wire(12, [0.5, 6.5, -2.15], 0.75);

  set.steam([-5.6, 6.5, -1.5], 0.6, 0);
  set.steam([3.55, 0.02, 2.05], 0.5, 1.7);

  set.scene.add(mirrored(await createSkyline(set.air.now)));
  const drone = await createDrone({ at: { x: 0, y: 4.75, z: -3.4 }, reach: 14, speed: 1.7, rest: 5 });
  set.scene.add(mirrored(drone.object));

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
  const stage = await set.finish({ x: 0.4, y: 3.55, z: 0 }, -2, (t) => {
    for (const sign of signs) sign.update(t);
    drone.update(t);
    cast.forEach((person, i) => {
      person.phase = t / (person.clip === 'walk' ? 1 : 3.6) + i * 0.37;
    });
    people.update(cast);
  });
  return { ...stage, pitch: 10 };
}
