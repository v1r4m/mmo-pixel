/** 의존 방향 검사: apps → content → shared. (docs/design/03-architecture.md §2) */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

interface Zone {
  dir: string;
  /** 가져올 수 있는 워크스페이스 패키지 */
  workspace: readonly string[];
  /** 외부 패키지. 배열이면 그것만, 함수면 참일 때만 허용 */
  external: readonly string[] | ((name: string) => boolean);
  /** vendor의 원본을 상대 경로로 가져와도 되는가 */
  vendor?: boolean;
}

const isNode = (name: string): boolean => name.startsWith('node:');
const RENDER = ['three', 'preact', '@preact/signals'];
const SERVER_ONLY = ['@colyseus/core', '@colyseus/ws-transport', 'colyseus', 'drizzle-orm', 'pg'];

const ZONES: readonly Zone[] = [
  { dir: 'packages/shared', workspace: [], external: ['@colyseus/schema'] },
  { dir: 'packages/content', workspace: ['@caravan/shared'], external: ['zod'] },
  {
    dir: 'apps/client',
    workspace: ['@caravan/shared', '@caravan/content'],
    external: (name) => !isNode(name) && !SERVER_ONLY.includes(name),
    vendor: true,
  },
  {
    dir: 'apps/server',
    workspace: ['@caravan/shared', '@caravan/content'],
    external: (name) => !RENDER.includes(name),
  },
  {
    dir: 'tools',
    workspace: ['@caravan/shared', '@caravan/content'],
    external: () => true,
    vendor: true,
  },
];

/** 시험과 빌드 설정은 실행 코드가 아니므로 개발 도구와 Node를 쓸 수 있다. 패키지 경계는 그대로 지킨다 */
const isDevFile = (path: string): boolean => /\/test\/|\.config\.ts$/.test(path);

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\bnew URL\(\s*)(['"])([^'"\n]+)\1/g;

export interface Source {
  /** 저장소 기준 경로, `/` 구분 */
  path: string;
  text: string;
}

const packageName = (spec: string): string =>
  isNode(spec) ? spec : spec.split('/', spec.startsWith('@') ? 2 : 1).join('/');

function problem(zone: Zone, path: string, spec: string): string | null {
  if (spec.startsWith('.')) {
    const target = posix.normalize(posix.join(posix.dirname(path), spec));
    if (target.startsWith(`${zone.dir}/`)) return null;
    if (zone.vendor && target.startsWith('vendor/')) return null;
    return '상대 경로로 자기 패키지를 벗어난다';
  }
  const name = packageName(spec);
  if (name.startsWith('@caravan/')) {
    if (!zone.workspace.includes(name)) return `${zone.dir}는 ${name}에 기댈 수 없다`;
    return spec === name ? null : `${name}의 내부 파일 대신 공개된 입구를 쓴다`;
  }
  if (isDevFile(path)) return null;
  const allowed = typeof zone.external === 'function' ? zone.external(name) : zone.external.includes(name);
  return allowed ? null : `${zone.dir}에서는 ${name}을(를) 쓸 수 없다`;
}

export function findViolations(sources: readonly Source[]): string[] {
  const found: string[] = [];
  for (const { path, text } of sources) {
    const zone = ZONES.find((z) => path.startsWith(`${z.dir}/`));
    if (!zone) {
      found.push(`${path}: 경계 규칙이 없는 폴더`);
      continue;
    }
    for (const match of text.matchAll(IMPORT)) {
      const spec = match[2] ?? '';
      const why = problem(zone, path, spec);
      const line = text.slice(0, match.index).split('\n').length;
      if (why) found.push(`${path}:${line} '${spec}': ${why}`);
    }
  }
  return found;
}

/** 워크스페이스의 모든 소스 */
export function readSources(root: string): Source[] {
  return ['apps', 'packages', 'tools'].flatMap((top) =>
    readdirSync(join(root, top), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.[cm]?[jt]sx?$/.test(f) && !/(^|[\\/])(node_modules|dist)[\\/]/.test(f))
      .map((f) => join(root, top, f))
      .filter((f) => existsSync(f))
      .map((f) => ({ path: relative(root, f).split(sep).join('/'), text: readFileSync(f, 'utf8') })),
  );
}
