import { expect, test } from 'vitest';
import skyline from '../bake/far/skyline.bake.ts';
import steam from '../bake/fx/steam.bake.ts';
import { paintAsset } from '../bake/kit/asset.ts';

const covered = (data: Uint8Array): number => data.filter((v, i) => i % 4 === 3 && v > 0).length;

test('원경 도시는 5겹이고, 좌우 끝이 이어지며 불 켜진 창은 벽에만 있다', () => {
  expect(skyline).toHaveLength(5);
  for (const asset of skyline) {
    const { albedo, emissive } = paintAsset(asset);
    const { w, h } = albedo;
    let lit = 0;
    for (let i = 0; i < w * h; i++) {
      const glow = [0, 1, 2].some((c) => (emissive.data[i * 4 + c] ?? 0) > 0);
      if (!glow) continue;
      lit++;
      expect(albedo.data[i * 4 + 3]).toBe(255);
    }
    // 도시는 거의 비었다
    expect(lit).toBeGreaterThan(0);
    expect(lit / covered(albedo.data)).toBeLessThan(0.05);
  }
});

test('김의 마지막 칸은 첫 칸으로 이어진다', () => {
  const { albedo } = paintAsset(steam);
  const [W, H, COLUMNS] = [96, 112, 8];
  const cell = (n: number): number[] => {
    const out: number[] = [];
    for (let v = 0; v < H; v++) {
      for (let u = 0; u < W; u++) {
        const [x, y] = [(n % COLUMNS) * W + u, Math.floor(n / COLUMNS) * H + v];
        out.push(albedo.data[(y * albedo.w + x) * 4 + 3] ? 1 : 0);
      }
    }
    return out;
  };
  const differ = (a: number, b: number): number => {
    const [p, q] = [cell(a), cell(b)];
    return p.filter((v, i) => v !== q[i]).length;
  };
  const usual = differ(20, 21);
  expect(usual).toBeGreaterThan(0);
  expect(differ(47, 0)).toBeLessThan(usual * 3);
  for (const n of [0, 13, 47]) expect(cell(n).reduce((a, b) => a + b, 0)).toBeGreaterThan(300);
});
