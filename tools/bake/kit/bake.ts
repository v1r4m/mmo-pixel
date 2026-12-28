import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Asset } from './asset.ts';
import { paintAsset } from './asset.ts';
import { inputHash, sha256 } from './hash.ts';
import { encodePng } from './png.ts';

/** 에셋 id → 입력 해시와 산출물(파일 이름 → 해시) */
type Manifest = Record<string, { input: string; files: Record<string, string> }>;

export interface BakeResult {
  baked: string[];
  cached: string[];
  removed: string[];
}

const MANIFEST = 'manifest.json';

export function findAssetFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.bake.ts'))
    .map((f) => join(dir, f))
    .sort();
}

function readManifest(outDir: string): Manifest {
  const path = join(outDir, MANIFEST);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Manifest) : {};
}

const intact = (outDir: string, files: Record<string, string>): boolean =>
  Object.entries(files).every(([f, hash]) => {
    const path = join(outDir, f);
    return existsSync(path) && sha256(readFileSync(path)) === hash;
  });

/** 바뀐 에셋만 굽고, 정의가 사라진 에셋의 산출물은 지운다. */
export async function bakeAll(files: readonly string[], outDir: string): Promise<BakeResult> {
  const before = readManifest(outDir);
  const after: Manifest = {};
  const result: BakeResult = { baked: [], cached: [], removed: [] };

  for (const file of files) {
    const input = inputHash(file);
    const { default: exported } = (await import(pathToFileURL(file).href)) as { default: Asset | Asset[] };
    for (const asset of [exported].flat()) {
      if (after[asset.id]) throw new Error(`에셋 id 중복: ${asset.id} (${file})`);
      const old = before[asset.id];
      if (old?.input === input && intact(outDir, old.files)) {
        after[asset.id] = old;
        result.cached.push(asset.id);
        continue;
      }
      const maps = paintAsset(asset);
      const outputs: Record<string, string> = {};
      for (const [suffix, image] of [
        ['a', maps.albedo],
        ['n', maps.normal],
        ['e', maps.emissive],
      ] as const) {
        const name = `${asset.id}_${suffix}.png`;
        const png = encodePng(image);
        mkdirSync(dirname(join(outDir, name)), { recursive: true });
        writeFileSync(join(outDir, name), png);
        outputs[name] = sha256(png);
      }
      after[asset.id] = { input, files: outputs };
      result.baked.push(asset.id);
    }
  }

  for (const [id, { files: old }] of Object.entries(before)) {
    if (after[id]) continue;
    for (const f of Object.keys(old)) rmSync(join(outDir, f), { force: true });
    result.removed.push(id);
  }
  mkdirSync(outDir, { recursive: true });
  const sorted = Object.fromEntries(Object.entries(after).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(join(outDir, MANIFEST), `${JSON.stringify(sorted, null, 2)}\n`);
  return result;
}
