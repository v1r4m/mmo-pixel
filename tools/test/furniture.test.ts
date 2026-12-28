import { FURNITURE_PARTS, FURNITURE_SHEET_HEIGHT, FURNITURE_SHEET_WIDTH } from '@caravan/shared';
import { expect, test } from 'vitest';
import furniture from '../bake/camper/furniture.bake.ts';
import { paintAsset } from '../bake/kit/asset.ts';

test('가구의 부분마다 앞면 그림이 있고 서로 겹치지 않는다', () => {
  const { data, w, h } = paintAsset(furniture).albedo;
  const taken = new Uint8Array(w * h);
  for (const { id, size, sheet } of FURNITURE_PARTS) {
    const [pw, ph, pd] = size;
    expect(sheet[0] + pw + pd, id).toBeLessThanOrEqual(FURNITURE_SHEET_WIDTH);
    expect(sheet[1] + ph + pd, id).toBeLessThanOrEqual(FURNITURE_SHEET_HEIGHT);
    let filled = 0;
    for (let b = 0; b < ph + pd; b++)
      for (let a = 0; a < pw + pd; a++) {
        const at = (h - 1 - sheet[1] - b) * w + sheet[0] + a;
        expect(taken[at], id).toBe(0);
        taken[at] = 1;
        if (a < pw && b < ph && data[at * 4 + 3]) filled++;
      }
    expect(filled / (pw * ph), id).toBeGreaterThan(0.12);
  }
});
