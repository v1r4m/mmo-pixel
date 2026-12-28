import { expect, test } from 'vitest';
import { paintAsset } from '../bake/kit/asset.ts';
import type { Image } from '../bake/kit/png.ts';
import { createField } from '../bake/kit/tile.ts';
import { RAMPS } from '../bake/ramps.ts';
import street from '../bake/textures/street.bake.ts';

const [W, H] = [64, 96];

test('무늬는 텍스처 크기로 감긴다', () => {
  const f = createField(W, H, 3);
  for (let v = 0; v < H; v += 5) {
    for (let u = 0; u < W; u += 3) {
      expect(f.noise(u + W, v - H, 16, 32, 1)).toBeCloseTo(f.noise(u, v, 16, 32, 1), 9);
      expect(f.cells(u - W, v + H, 16, 2).edge).toBeCloseTo(f.cells(u, v, 16, 2).edge, 9);
      expect(f.specks(u + W, v, 0.3, 4)).toBe(f.specks(u, v, 0.3, 4));
    }
  }
});

test('크기를 나누지 못하는 칸은 거절한다', () => {
  expect(() => createField(W, H, 1).noise(0, 0, 24, 32, 0)).toThrow();
});

/** 두 열의 평균 색 차이 */
function columnStep({ w, h, data }: Image, x: number, next = (x + 1) % w): number {
  let sum = 0;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      sum += Math.abs((data[(y * w + x) * 4 + c] ?? 0) - (data[(y * w + next) * 4 + c] ?? 0));
    }
  }
  return sum / h;
}

test.each(street)('$id: 색은 램프 안에 있고 거칠기가 한 가지가 아니다', (asset) => {
  const { albedo, normal } = paintAsset(asset);
  const allowed = new Set(Object.values(RAMPS).flat());
  const used = new Set<number>();
  for (let i = 0; i < albedo.data.length; i += 4) {
    if (!albedo.data[i + 3]) continue; // 도장의 빈 곳
    used.add(((albedo.data[i] ?? 0) << 16) | ((albedo.data[i + 1] ?? 0) << 8) | (albedo.data[i + 2] ?? 0));
  }
  expect([...used].filter((c) => !allowed.has(c))).toEqual([]);

  // 어느 재질도 한 가지 거칠기로만 되어 있지 않다
  const rough = new Set<number>();
  for (let i = 2; i < normal.data.length; i += 4) rough.add(normal.data[i] ?? 0);
  expect(rough.size).toBeGreaterThan(1);
});

// 줄눈이 강한 재질은 줄눈이 끊김을 가려 이 방법으로 가릴 수 없다. 그쪽은 위의 감김 검사와 눈으로 본다.
test.each(['street/asphalt', 'street/brick', 'street/wood'])(
  '%s: 좌우 경계가 이어지고, 일부러 끊으면 걸린다',
  (id) => {
    const asset = street.find((a) => a.id === id);
    if (!asset) throw new Error(id);
    const { albedo } = paintAsset(asset);
    const limit = Math.max(...Array.from({ length: albedo.w - 1 }, (_, x) => columnStep(albedo, x))) * 1.1;
    expect(columnStep(albedo, albedo.w - 1)).toBeLessThanOrEqual(limit);
    const cut = Math.floor(albedo.w * 0.7) + 5;
    expect(columnStep(albedo, cut, 0)).toBeGreaterThan(limit);
  },
);
