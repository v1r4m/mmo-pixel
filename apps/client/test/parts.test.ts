import type { Fitting } from '@caravan/shared';
import { FITTINGS, FITTINGS_SHEET, fittingAt } from '@caravan/shared';
import { Box3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { Building } from '../src/world/parts.ts';

const NAMES = Object.keys(FITTINGS) as Fitting[];

test('부품 그림이 시트 안에 있고 서로 겹치지 않는다', () => {
  let end = 0;
  for (const name of NAMES) {
    const [w, h] = FITTINGS[name];
    expect(fittingAt(name)).toBeGreaterThanOrEqual(end);
    end = fittingAt(name) + w;
    expect(h).toBeLessThanOrEqual(FITTINGS_SHEET[1]);
  }
  expect(end).toBeLessThanOrEqual(FITTINGS_SHEET[0]);
});

type Kit = Building<'wall' | 'corrugated'>;
const PARTS: Readonly<Record<string, (b: Kit) => void>> = {
  ruinLeft: (b) => b.ruin('wall', 'wall', [4, 2.5, 3], [0, 0, 0], { side: 'left', w: 2, h: 2 }),
  ruinRight: (b) => b.ruin('wall', 'wall', [4, 2.5, 3], [0, 0, 0], { side: 'right', w: 2, h: 2 }),
  tank: (b) => b.tank('wall', 0.6, 1, [0, 0, 0]),
  chimney: (b) => void b.chimney(1.5, [0, 0, 0]),
  blower: (b) => b.blower('wall', [0, 0, 0]),
  hut: (b) => b.hut('wall', 1.7, 2.3, [0, 0, 0]),
  parapet: (b) => b.parapet('wall', 0, 4, 0, 0, 0.5, 1.9),
  antenna: (b) => b.antenna(2, [0, 0, 0]),
  window: (b) => b.window('wall', 'window-lit', 0, 1, 0),
  ac: (b) => b.ac(0, 2, 0),
  pipe: (b) =>
    b.pipe('wall', 0.08, [
      [0, 0, 0],
      [0, 3, 0],
      [2, 3, 0],
      [2, 3, 1],
    ]),
  duct: (b) =>
    b.duct('wall', 0.4, [
      [0, 0, 0],
      [0, 3, 0],
      [2, 3, 0],
    ]),
  shutter: (b) => b.shutter('wall', 'wall', 2, 2, 0.3, [0, 0, 0]),
  scaffold: (b) => b.scaffold(3, 2, [0, 0, 0], 'wall'),
  escape: (b) => b.escape('wall', -1.4, 1.4, [2.5, 4.7, 6.9], 0),
  flight: (b) => b.flight('wall', -1, 1, 0, 3, 0, 0.8),
  canopy: (b) => b.canopy('wall', 3, [0, 3, 0]),
};

const boxOf = (draw: (b: Kit) => void, seed = 1) => {
  const building: Kit = new Building(seed);
  draw(building);
  const box = new Box3();
  const data: number[] = [];
  for (const [, geometry] of building.shapes()) {
    for (const name of ['position', 'normal', 'uv']) data.push(...(geometry.getAttribute(name)?.array ?? []));
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  return { box, data };
};

test.each(Object.entries(PARTS))('%s: 좌표가 온전하고 같은 시드면 같다', (_, draw) => {
  const { box, data } = boxOf(draw);
  expect(data.length).toBeGreaterThan(0);
  expect(data.every(Number.isFinite)).toBe(true);
  expect(box.isEmpty()).toBe(false);
  expect(boxOf(draw).data).toEqual(data);
});

test('무너진 층은 어떤 시드에서도 건물의 폭과 바닥을 벗어나지 않는다', () => {
  for (let seed = 0; seed < 40; seed++) {
    for (const draw of [PARTS.ruinLeft, PARTS.ruinRight]) {
      if (!draw) throw new Error('부품이 없다');
      const { box } = boxOf(draw, seed);
      expect(box.min.y).toBeGreaterThanOrEqual(-0.001);
      expect(box.min.x).toBeGreaterThanOrEqual(-2.15);
      expect(box.max.x).toBeLessThanOrEqual(2.15);
    }
  }
});
