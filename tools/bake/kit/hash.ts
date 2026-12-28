import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../..');
const IMPORT = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+|@caravan\/[a-z]+)['"]/g;

export const sha256 = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');

const locate = (from: string, path: string): string =>
  path.startsWith('@caravan/')
    ? resolve(ROOT, 'packages', path.slice('@caravan/'.length), 'src/index.ts')
    : resolve(dirname(from), path);

/** 파일과, 거기서 상대 경로나 우리 패키지로 이어지는 모든 소스. 경로순. */
export function sourcesOf(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    for (const [, path] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (path) visit(locate(file, path));
    }
  };
  for (const entry of entries) visit(resolve(entry));
  return [...seen].sort();
}

/** 결과를 바꿀 수 있는 모든 것의 해시: 에셋 소스, 굽기 도구, pixelcore, PNG 압축기 버전. */
export function inputHash(assetFile: string): string {
  const files = sourcesOf([assetFile, resolve(import.meta.dirname, 'bake.ts')]);
  const lines = files.map((f) => `${relative(ROOT, f).split(sep).join('/')} ${sha256(readFileSync(f))}`);
  lines.push(`pixelcore ${sha256(readFileSync(resolve(ROOT, 'vendor/pixelcore.sha256')))}`);
  lines.push(`zlib ${process.versions.zlib}`);
  return sha256(lines.join('\n'));
}
