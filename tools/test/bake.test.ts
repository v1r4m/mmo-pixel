import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Asset } from '../bake/kit/asset.ts';
import { paintAsset } from '../bake/kit/asset.ts';
import { bakeAll } from '../bake/kit/bake.ts';
import { inputHash, sourcesOf } from '../bake/kit/hash.ts';
import { extractMaps } from '../bake/kit/maps.ts';
import { px } from '../bake/kit/pixelcore.ts';
import { decodePng, encodePng } from '../bake/kit/png.ts';
import samples from '../bake/textures/test.bake.ts';

const SAMPLE = join(import.meta.dirname, '../bake/textures/test.bake.ts');
const panels = samples.find((a) => a.id === 'test/panels') as Asset;
const grid = samples.find((a) => a.id === 'test/grid') as Asset;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bake-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const pngs = (d: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(d, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.png'))
      .sort()
      .map((f) => [f, readFileSync(join(d, f)).toString('base64')]),
  );

/** 높이 z(바이트)를 가로로 늘어놓은 한 줄짜리 버퍼의 노멀 [x, y] */
function normals(zs: number[], wrap = false): [number, number][] {
  const pb = new px.PixelBuf(zs.length, 1);
  zs.forEach((z, x) => {
    if (z > 0) pb.brush({ z: z / 255 }).put(x, 0, 0x808080);
  });
  const { data } = extractMaps(pb, { relief: 0.5, wrap }).normal;
  return zs.map((_, x) => [(data[x * 4] ?? 0) - 128, (data[x * 4 + 1] ?? 0) - 128]);
}

test('PNG는 왕복해도 같다', () => {
  const data = Uint8Array.from({ length: 5 * 3 * 4 }, (_, i) => (i * 37) % 256);
  expect(decodePng(encodePng({ w: 5, h: 3, data }))).toEqual({ w: 5, h: 3, data });
});

test('두 번 구우면 바이트까지 같고, 굽는 순서와 무관하다', async () => {
  const other = mkdtempSync(join(tmpdir(), 'bake-'));
  try {
    await bakeAll([SAMPLE], dir);
    paintAsset(panels); // 엔진 상태를 흐트러뜨린다
    paintAsset(grid);
    await bakeAll([SAMPLE], other);
    expect(Object.keys(pngs(dir))).toHaveLength(samples.length * 3);
    expect(pngs(other)).toEqual(pngs(dir));
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test('바뀌지 않으면 굽지 않고, 산출물이 망가지면 다시 굽는다', async () => {
  const ids = samples.map((a) => a.id);
  expect((await bakeAll([SAMPLE], dir)).baked).toEqual(ids);
  const file = join(dir, 'test/panels_a.png');
  const { mtimeMs } = statSync(file);
  expect(await bakeAll([SAMPLE], dir)).toEqual({ baked: [], cached: ids, removed: [] });
  expect(statSync(file).mtimeMs).toBe(mtimeMs);

  const good = readFileSync(file);
  writeFileSync(file, 'broken');
  expect((await bakeAll([SAMPLE], dir)).baked).toEqual(['test/panels']);
  expect(readFileSync(file)).toEqual(good);
});

test('정의가 사라진 에셋의 산출물은 지운다', async () => {
  await bakeAll([SAMPLE], dir);
  expect((await bakeAll([], dir)).removed).toEqual(['test/grid', 'test/panels']);
  expect(pngs(dir)).toEqual({});
});

test('입력 해시는 가져다 쓰는 소스까지 따라간다', () => {
  const shared = join(dir, 'ramps.ts');
  const asset = join(dir, 'a.bake.ts');
  writeFileSync(shared, 'export const a = 1;\n');
  writeFileSync(asset, "import { a } from './ramps.ts';\nexport default a;\n");
  expect(sourcesOf([asset])).toEqual([asset, shared]);
  const before = inputHash(asset);
  expect(inputHash(asset)).toBe(before);
  writeFileSync(shared, 'export const a = 2;\n');
  expect(inputHash(asset)).not.toBe(before);
});

test('솟은 칸의 왼쪽은 왼쪽을, 오른쪽은 오른쪽을 본다', () => {
  // z가 작을수록 앞이다: 가운데 두 칸이 솟았다
  const [far, left, , , right] = normals([128, 128, 124, 124, 128, 128]);
  expect(far).toEqual([0, 0]);
  expect(left?.[0]).toBeLessThan(-20);
  expect(right?.[0]).toBeGreaterThan(20);
});

test('물체 경계와 빈 칸은 경사로 보지 않는다', () => {
  for (const [x, y] of normals([128, 128, 60, 60, 0, 0])) expect([x, y]).toEqual([0, 0]);
});

test('반복 텍스처는 반대편과 이어진다', () => {
  expect(normals([124, 128, 128, 128])[3]).toEqual([0, 0]);
  expect(normals([124, 128, 128, 128], true)[3]?.[0]).toBeLessThan(-20);
});

test('노멀 y는 위가 양수다', () => {
  const pb = new px.PixelBuf(1, 1);
  pb.brush({ z: 0.5, nx: 0, ny: 0.7 }).put(0, 0, 0x808080); // pixelcore에서는 아래를 본다
  expect(extractMaps(pb).normal.data[1]).toBeLessThan(60);
});

test('철판의 이음매에 노멀이 생기고 발광은 창에만 있다', () => {
  const { albedo, normal, emissive } = paintAsset(panels);
  let tilted = 0;
  for (let i = 0; i < normal.data.length; i += 4) {
    if (Math.abs((normal.data[i] ?? 0) - 128) + Math.abs((normal.data[i + 1] ?? 0) - 128) > 20) tilted++;
  }
  const share = tilted / (88 * 56);
  expect(share).toBeGreaterThan(0.05);
  expect(share).toBeLessThan(0.6);
  const at = (x: number, y: number): number => (y * panels.size[0] + x) * 4;
  expect(emissive.data[at(48, 30)]).toBe(200);
  expect(emissive.data[at(10, 10)]).toBe(0);
  expect(albedo.data[at(0, 0) + 3]).toBe(0);
  expect(albedo.data[at(10, 10) + 3]).toBe(255);
});
