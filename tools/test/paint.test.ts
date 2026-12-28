import type { Sheet } from '@caravan/shared';
import { CAMPER, DECAL, PAINT_SIZES, PLAIN, painted, stick } from '@caravan/shared';
import { expect, test } from 'vitest';
import body from '../bake/camper/body.bake.ts';
import decals from '../bake/camper/decals.bake.ts';
import load from '../bake/camper/load.bake.ts';
import { paintAsset } from '../bake/kit/asset.ts';

const assets = new Map([...body, ...decals, ...load].map((asset) => [asset.id, asset]));
const read = (name: string): Sheet => {
  const asset = assets.get(`camper/${name}`);
  if (!asset) throw new Error(`에셋이 없다: ${name}`);
  const { w, h, data } = paintAsset(asset).albedo;
  return { width: w, height: h, data: new Uint8ClampedArray(data) };
};
const SKINS = [
  'side',
  'side-2',
  'side-3',
  'tail',
  'nose',
  'awning',
  'awning-2',
  'awning-3',
  'awning-4',
  'awning-5',
];
const skins = new Map(SKINS.map((name) => [name, { base: read(name), coat: read(`${name}-coat`) }]));
const skin = (name: string) => skins.get(name) as NonNullable<ReturnType<typeof skins.get>>;
const stock = { coats: read('coats'), decals: read('decals') };

test('처음 칠로 칠하면 구운 그림과 한 텍셀도 다르지 않다', () => {
  for (const name of SKINS) {
    const it = skin(name);
    expect(Buffer.from(painted(it, PLAIN.colors, stock)).equals(Buffer.from(it.base.data)), name).toBe(true);
  }
});

test('색을 바꾸면 칠한 자리만 모두 바뀌고, 세 자리가 저마다 따로 바뀐다', () => {
  for (const name of SKINS) {
    const it = skin(name);
    for (const zone of [0, 1, 2]) {
      const colors = PLAIN.colors.map((c, i) => (i === zone ? 6 : c)) as unknown as typeof PLAIN.colors;
      const out = painted(it, colors, stock);
      let wrong = 0;
      for (let i = 0; i < out.length; i += 4) {
        const changed = [0, 1, 2].some((c) => out[i + c] !== it.base.data[i + c]);
        const mine = it.coat.data[i + 3] ? (it.coat.data[i] ?? 0) / 60 - 1 === zone : false;
        if (changed !== mine) wrong++;
      }
      expect(wrong, `${name} ${zone}`).toBe(0);
    }
  }
});

test('데칼은 제자리에만 붙고, 창틀에 걸치지 않는다', () => {
  for (const name of SKINS.slice(0, 3)) {
    const it = skin(name);
    for (let which = 0; which < PAINT_SIZES.decals; which++) {
      const plain = painted(it, PLAIN.colors, stock);
      const out = new Uint8ClampedArray(plain);
      stick(out, it, [which, which], stock);
      let [count, outside] = [0, 0];
      for (let i = 0; i < out.length; i += 4) {
        if (![0, 1, 2].some((c) => out[i + c] !== plain[i + c])) continue;
        count++;
        const [x, y] = [(i / 4) % CAMPER.size[0], CAMPER.size[1] - 1 - Math.floor(i / 4 / CAMPER.size[0])];
        const inside = DECAL.at.some(
          ([l, b]) => x >= l && x < l + DECAL.size && y >= b && y < b + DECAL.size,
        );
        if (!inside) outside++;
      }
      expect(outside).toBe(0);
      if (which) expect(count, `${name} ${which}`).toBeGreaterThan(60);
      else expect(count).toBe(0);
    }
  }
});
