import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import { DEFAULT_LOOKS } from '../looks/wardrobe.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { Building } from '../world/parts.ts';
import { createSkyline } from '../world/skyline.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const EIGHTH = Math.PI / 4;
const CURB = 0.16;
const SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['repair', 4.5, 7.55, -2.3],
  ['open', 1.4, 2.1, -1.25],
];

/** 부품 견본: 부품만으로 지은 건물 다섯 채. 왼쪽부터 무너진 벽돌집, 계단탑, 찻집, 간판 건물, 덕트 창고 */
export async function createParts(params: Params): Promise<Stage> {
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
      'tread-plate',
      'tarp',
    ] as const,
    params,
    {
      y: 0,
      puddles: [
        { x: -0.6, z: 3, w: 3.6, d: 0.8 },
        { x: 6.2, z: 2.5, w: 2.4, d: 0.6 },
        { x: -7.4, z: 2.6, w: 2.2, d: 0.5 },
      ],
      drops: params.weather === 'rain' ? 0.95 : 0.12,
    },
  );
  set.floor('asphalt', 50, 14, 0, 0, 15.2);
  set.put('paver', 50, CURB, 9, 0, 0, 1.3);
  const b = new Building<
    | 'concrete'
    | 'brick'
    | 'wood'
    | 'glass'
    | 'shutter'
    | 'wall-tile'
    | 'corrugated'
    | 'rust-plate'
    | 'tread-plate'
    | 'tarp'
  >(params.seed * 101);
  const G = CURB;

  // 1. 벽돌집: 맨 위층의 오른쪽 모서리가 무너졌다
  b.block('brick', 4.6, 5.2, 4, -9.4, G, -1.2);
  b.block('concrete', 4.8, 0.3, 4.1, -9.4, G + 2.9, -1.08);
  b.ruin('brick', 'wood', [4.6, 2.5, 4], [-9.4, G + 5.2, -1.2], { side: 'right', w: 2.7, h: 2.1 });
  b.shutter('concrete', 'shutter', 2.3, 2.25, 0.36, [-10.05, G, -1.2]);
  b.entry('concrete', -8.05, G, -1.2, 'door-red');
  b.window('concrete', 'window-boarded', -10.4, G + 3.65, -1.2);
  b.window('concrete', 'window-lit', -8.5, G + 3.65, -1.2);
  b.ac(-9.45, G + 3.4, -1.2, 0.2, 'ac-old', true);
  b.pipe('rust-plate', 0.08, [
    [-7.19, G + 5.5, -1.08],
    [-7.19, G + 0.2, -1.08],
  ]);
  b.tank('wood', 0.62, 1.15, [-10.45, G + 7.85, -2.6], 0.5);

  // 2. 계단탑: 좁고 높다. 층마다 비상계단
  b.block('corrugated', 3.3, 8.1, 3, -5.1, G, -3.6);
  b.block('concrete', 3.5, 1.1, 3.1, -5.1, G, -3.5);
  b.coping('concrete', -6.8, -3.4, G + 8.1, -3.6);
  b.escape('tread-plate', -6.55, -3.75, [G + 2.7, G + 4.9, G + 7.1], -3.6);
  b.window('concrete', 'window-dark', -4.35, G + 3.1, -3.6);
  b.window('concrete', 'window-blind', -5.8, G + 5.35, -3.6);
  b.entry('concrete', -4.4, G, -3.5);
  b.face('meter', -5.5, G + 1.3, -3.5);
  b.face('meter', -6, G + 1.3, -3.5);
  b.antenna(2.1, [-6.2, G + 8.2, -4.6]);
  b.blower('rust-plate', [-4.3, G + 8.1, -4.2], -1, 0.8);

  // 3. 찻집: 낮은 지붕 위로 하늘이 열린다. 가장 따뜻한 곳
  b.block('wall-tile', 0.9, 2.9, 3.6, -2.75, G, -1.5);
  b.block('wall-tile', 1.7, 2.9, 3.6, 1.05, G, -1.5);
  b.block('concrete', 5.2, 0.28, 3.9, -0.7, G + 2.9, -1.3);
  b.block('wood', 3, 0.5, 0.3, -0.95, G + 2.4, -1.45);
  b.canopy('tarp', 3, [-1.1, G + 2.72, -1.35], 1.15);
  b.railing(-3.2, 1.8, G + 3.18, -1.45, 5);
  b.hut('wall-tile', 1.7, 2.3, [-2.1, G + 3.18, -3.2], 'door-red');
  const flue = b.chimney(1.5, [-0.65, G + 3.18, -2.8]);
  b.blower('rust-plate', [0.5, G + 3.18, -2.6]);

  // 4. 간판 건물: 뒤로 물러나는 두 덩어리와 지붕의 철골
  b.block('concrete', 3.9, 6.1, 4, 4.5, G, -1.9);
  b.block('concrete', 2.4, 1.1, 2.6, 5.1, G + 6.1, -3.1);
  b.parapet('concrete', 2.55, 6.45, G + 6.1, -1.9, 0.5, 1.9);
  b.shutter('rust-plate', 'shutter', 2.1, 2.2, 0, [4, G, -1.9]);
  b.entry('concrete', 5.75, G, -1.9, 'door-grey');
  b.scaffold(3.2, 2.35, [4.5, G + 6.28, -2.4]);
  // 간판의 변압기를 받치는 팔
  b.bar([6.1, 7.8, -2.4], [6.95, 7.8, -2.4], 0.035);
  b.bar([6.1, 7.2, -2.4], [6.85, 7.78, -2.4], 0.025);
  for (const y of [3.2, 4.75]) {
    b.window('concrete', y > 4 ? 'window-lit' : 'window-dark', 3.45, G + y, -1.9);
    b.window('concrete', y > 4 ? 'window-broken' : 'window-blind', 4.85, G + y, -1.9);
    b.ac(y > 4 ? 5.85 : 5.95, G + y + (y > 4 ? 0.3 : 0), -1.9, 0.5, y > 4 ? 'ac' : 'ac-old', y > 4);
  }
  b.pipe('rust-plate', 0.07, [
    [2.75, G + 0.3, -1.78],
    [2.75, G + 5.2, -1.78],
    [1.65, G + 5.2, -1.78],
    [1.65, G + 3.18, -1.78],
  ]);

  // 5. 창고: 굵은 덕트와 바깥 계단, 왼쪽이 무너졌다
  b.block('rust-plate', 4.6, 3.1, 4, 9.2, G, -1.3);
  b.ruin(
    'concrete',
    'corrugated',
    [4.6, 2.4, 4],
    [9.2, G + 3.1, -1.3],
    { side: 'left', w: 2, h: 1.7 },
    0.3125,
  );
  b.flight('tread-plate', 7.2, 9.7, G, G + 3.1, -0.75, 0.8);
  b.block('tread-plate', 1.8, 0.1, 1, 10.6, G + 3.02, -0.3);
  b.railing(9.8, 11.4, G + 3.1, -0.35);
  b.entry('rust-plate', 10.2, G + 3.12, -1.3);
  b.face('vent', 8.1, G + 2.1, -1.3);
  b.duct('corrugated', 0.5, [
    [10.9, G + 1.2, -1],
    [10.9, G + 2.5, -1],
  ]);
  b.tank('corrugated', 0.7, 1, [10, G + 5.65, -2.4], 0.6);
  await set.raise(b);

  // 찻집의 유리 정면
  set.put('glass', 3, 2.4, 0.2, -0.95, G, -1.6);

  // 길가: 전봇대와 전선
  set.steel(0.1, 3.6, 0.1, [2.35, G + 1.8, 0.75]);
  set.front('concrete', 0.4, 12, 0.4, 7.25, -0.2, 5.8);
  set.steel(1.6, 0.1, 0.1, [7.25, 8.7, 5.6]);
  set.wire(34, [2, 10, 3.4], 1.15);
  set.wire(34, [2, 9.95, 3.4], 1.4);
  set.wire(8.62, [-1.41, 8.78, -2.5], 1.1);

  set.lamp(0xffb35c, [0.5, 0.08, 0.2], [-0.95, 2.32, -1.1], new Lamp(0xffa04a, 24, 10, true), [0, -0.3, 0.5]);
  set.steel(0.8, 0.08, 0.2, [2.05, G + 3.62, 0.8]);
  set.lamp(0x9fdcff, [0.42, 0.07, 0.16], [1.9, G + 3.54, 0.8], new Lamp(0x5fb4e8, 12, 8), [0, -0.6, 0.6]);
  set.light(new Lamp(0xffa04a, 5, 4.5), [-8.5, 4, -0.5]);
  // 계단탑의 문 위와 바깥 계단 끝의 갓등
  for (const [x, y, z, power] of [
    [-4.4, 2.62, -3.2, 9],
    [10.2, 5.75, -0.95, 8],
    // 무너진 방에 누가 전구를 달았다
    [-8.1, G + 6.7, -4.7, 7],
    [-4.5, G + 6.55, -3.2, 5],
  ] as const) {
    set.steel(0.3, 0.06, 0.24, [x, y + 0.07, z]);
    set.lamp(0xffd0a0, [0.2, 0.08, 0.14], [x, y, z], new Lamp(0xffb070, power, 6), [0, -0.25, 0.5]);
  }
  set.steam(flue, 0.6, 0.4);
  set.scene.add(mirrored(await createSkyline(set.air.now)));

  const signs = await Promise.all(
    SIGNS.map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, params.seed * 31 + i, set.air.ambient);
      sign.object.position.set(x, y, z);
      set.scene.add(mirrored(sign.object));
      return sign;
    }),
  );
  const bank = new LookBank(8);
  const [look] = DEFAULT_LOOKS.slice(2);
  if (!look) throw new Error('주인공의 외형이 없다');
  const { worn, ready } = bank.wear(look);
  await ready;
  const hero: Person = { worn, x: -0.4, y: G, z: 0.4, heading: 6.5 * EIGHTH, clip: 'idle', phase: 0 };
  const people = new People(bank, 1);
  set.scene.add(mirrored(people.object));
  const stage = await set.finish({ x: 0, y: 4.35, z: 0 }, -2, (t) => {
    for (const sign of signs) sign.update(t);
    people.update([{ ...hero, phase: t / 3.6 }]);
  });
  return { ...stage, pitch: 8 };
}
