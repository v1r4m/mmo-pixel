import { CAMPER, loadAt } from '@caravan/shared';
import { expect, test } from 'vitest';
import body from '../bake/camper/body.bake.ts';
import load from '../bake/camper/load.bake.ts';
import { paintAsset } from '../bake/kit/asset.ts';
import { sourcesOf } from '../bake/kit/hash.ts';

const [W, H] = CAMPER.size;

test('옆면의 창은 모두 빛나고, 바퀴 자리는 뚫려 있다', () => {
  const side = body.find(({ id }) => id === 'camper/side');
  if (!side) throw new Error('옆면이 없다');
  const { albedo, emissive } = paintAsset(side);
  const at = (x: number, y: number): number => ((H - 1 - y) * W + x) * 4;
  for (const x of CAMPER.wheels) expect(albedo.data[at(x, CAMPER.wheel.radius) + 3]).toBe(0);
  for (const { x, y, w, h } of [CAMPER.windows.bed, CAMPER.windows.kitchen, CAMPER.windows.bunk]) {
    let lit = 0;
    for (let v = y; v < y + h; v++)
      for (let u = x; u < x + w; u++) if ((emissive.data[at(u, v)] ?? 0) > 60) lit++;
    expect(lit / (w * h)).toBeGreaterThan(0.4);
  }
});

test('차의 치수를 고치면 그림도 다시 굽는다', () => {
  const file = new URL('../bake/camper/body.bake.ts', import.meta.url).pathname;
  expect(sourcesOf([file]).some((path) => path.endsWith('packages/shared/src/camper.ts'))).toBe(true);
});

test('짐마다 제자리에 그림이 있다', () => {
  const sheet = load.find(({ id }) => id === 'camper/load');
  if (!sheet) throw new Error('짐이 없다');
  const { w, h, data } = paintAsset(sheet).albedo;
  for (const name of Object.keys(CAMPER.load) as (keyof typeof CAMPER.load)[]) {
    let filled = 0;
    for (let v = 0; v < h; v++)
      for (let u = loadAt(name); u < loadAt(name) + CAMPER.load[name]; u++)
        if (data[(v * w + u) * 4 + 3]) filled++;
    expect(filled, name).toBeGreaterThan(100);
  }
});
