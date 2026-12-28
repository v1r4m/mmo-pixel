import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const IDS = [
  'asphalt',
  'paver',
  'concrete',
  'shutter',
  'wall-tile',
  'glass',
  'tarp',
  'brick',
  'wood',
  'corrugated',
  'rust-plate',
] as const;

/** 간판 견본: 깊이가 다른 상가 세 채에 간판 10종을 건다 */
const PLACES: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['inn', -9.1, 4.3, -0.6],
  ['whale', -5.9, 6.3, -1.2],
  ['moon', -4.6, 3.5, -0.9],
  ['rest', -6.2, 1.35, 0.4],
  ['radio', 0.4, 6.5, -1.9],
  ['noodle', 0.6, 3.75, -1.5],
  ['open', 2.0, 1.7, -2.1],
  ['fish', 6.1, 5.9, -0.8],
  ['pharmacy', 9.0, 5.6, -0.7],
  ['repair', 7.2, 3.5, -0.6],
];

export async function createSigns(params: Params): Promise<Stage> {
  const set = await StageSet.load(IDS, params);
  set.floor('asphalt', 40, 14, 0, 0, 16);
  set.put('paver', 40, 0.16, 6, 0, 0, 2);

  // 왼쪽: 여관과 목욕탕
  set.put('brick', 7.4, 2.8, 3, -6.9, 0, -1.4);
  set.put('concrete', 7.6, 0.25, 3.3, -6.9, 2.8, -1.3);
  set.put('concrete', 7.4, 5.4, 3, -6.9, 3.05, -1.6);
  // 가운데: 국숫집. 한 걸음 물러나 있다
  set.put('wall-tile', 6.2, 2.9, 3, 0.2, 0, -2.6);
  set.put('glass', 4, 3, 0.3, 1.8, 0.16, -2.45);
  set.put('concrete', 6.4, 0.25, 3.3, 0.2, 2.9, -2.4);
  set.put('wood', 6.2, 4.6, 3, 0.2, 3.15, -2.6);
  // 오른쪽: 수리점과 약방
  set.put('shutter', 5, 2.7, 3, 6.4, 0, -1.3);
  set.put('concrete', 1.6, 2.9, 3, 9.6, 0, -1.1);
  set.put('concrete', 7.4, 0.25, 3.3, 6.9, 2.8, -1.0);
  set.put('corrugated', 7.2, 4.8, 3, 6.9, 3.05, -1.2);
  set.light(new Lamp(0xffa050, 7, 6), [1.6, 1.3, -1.4]);

  const signs = await Promise.all(
    PLACES.map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, params.seed * 31 + i, set.air.ambient);
      sign.object.position.set(x, y, z);
      set.scene.add(sign.object);
      return sign;
    }),
  );
  return set.finish({ x: 0, y: 3.4, z: 0 }, -1, (t) => {
    for (const sign of signs) sign.update(t);
  });
}
