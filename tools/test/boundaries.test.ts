import { join } from 'node:path';
import { expect, test } from 'vitest';
import { findViolations, readSources } from '../check/boundaries.ts';

const check = (path: string, spec: string): string[] =>
  findViolations([{ path, text: `import { x } from '${spec}';\n` }]);

test('저장소가 의존 방향을 지킨다', () => {
  const sources = readSources(join(import.meta.dirname, '../..'));
  expect(sources.length).toBeGreaterThan(20);
  expect(findViolations(sources)).toEqual([]);
});

test.each([
  ['packages/shared/src/a.ts', '@caravan/content'],
  ['packages/shared/src/a.ts', 'node:fs'],
  ['packages/shared/src/a.ts', 'three/webgpu'],
  ['packages/shared/src/a.ts', '../../content/src/index.ts'],
  ['packages/content/src/a.ts', '@caravan/client'],
  ['packages/content/src/a.ts', 'three'],
  ['apps/client/src/a.ts', '@caravan/server'],
  ['apps/client/src/a.ts', '../../server/src/index.ts'],
  ['apps/client/src/a.ts', '@colyseus/core'],
  ['apps/client/src/a.ts', 'node:path'],
  ['apps/client/test/a.test.ts', '@caravan/server'],
  ['apps/server/src/a.ts', '@caravan/client'],
  ['apps/server/src/a.ts', 'three/tsl'],
  ['apps/server/src/a.ts', '../../../vendor/pixelcore/assets/engine/pixelcore.js'],
  ['apps/server/src/a.ts', '@caravan/shared/src/constants.ts'],
  ['elsewhere/a.ts', 'zod'],
])('막는다: %s → %s', (path, spec) => {
  expect(check(path, spec)).toHaveLength(1);
});

test.each([
  ['packages/shared/src/a.ts', '@colyseus/schema'],
  ['packages/content/src/zones/a.ts', '../items.ts'],
  ['packages/content/src/a.ts', '@caravan/shared'],
  ['packages/shared/test/a.test.ts', 'vitest'],
  ['apps/client/src/looks/a.ts', '../../../../vendor/pixelcore/assets/engine/body.js'],
  ['apps/client/src/a.ts', '@colyseus/sdk'],
  ['apps/server/src/a.ts', 'node:crypto'],
])('허용한다: %s → %s', (path, spec) => {
  expect(check(path, spec)).toEqual([]);
});

test('여러 줄, 부수 효과, 동적 import와 다시 내보내기도 본다', () => {
  const spec = "'three'";
  const text = [
    `import {\n  a,\n} from ${spec};`,
    `import ${spec};`,
    `const b = await import(${spec});`,
    `export * from ${spec};`,
  ].join('\n');
  const found = findViolations([{ path: 'apps/server/src/a.ts', text }]);
  expect(found.map((v) => v.split(' ')[0])).toEqual([3, 4, 5, 6].map((n) => `apps/server/src/a.ts:${n}`));
});
