import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { expect, test } from 'vitest';

const ROOT = join(import.meta.dirname, '../../vendor');
const DIR = join(ROOT, 'pixelcore');

test('vendor/pixelcore는 원본과 같다', () => {
  const actual = readdirSync(DIR, { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory() && e.name !== '.DS_Store')
    .map((e) => {
      const path = join(e.parentPath, e.name);
      const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
      return `${hash}  ${relative(DIR, path).split(sep).join('/')}`;
    });
  const expected = readFileSync(join(ROOT, 'pixelcore.sha256'), 'utf8').trim().split('\n');
  // 바뀐 파일: 양쪽 목록에 하나씩, 추가·삭제: 한쪽에만 나온다
  const diff = {
    unexpected: actual.filter((l) => !expected.includes(l)),
    missing: expected.filter((l) => !actual.includes(l)),
  };
  expect(diff).toEqual({ unexpected: [], missing: [] });
});

test('엔진이 Node에서 브라우저 없이 픽셀을 칠한다', async () => {
  // 경로를 변수로 두어 타입 검사가 vendor의 JS를 따라가지 않게 한다
  const entry = join(DIR, 'assets/engine/pixelcore.js');
  const px = await import(entry);
  px.setFrame(64, 64);
  const pb = new px.PixelBuf(16, 16);
  const ramp = px.rampFrom([0x101018, 0x505868, 0xa0a8b8], 5);
  const material = { ramp, pattern: px.patternOf('panels', { cell: [8, 8] }) };
  px.paintSurface(pb, px.shapeRect(2, 2, 12, 12), px.formFlat(), material, { z: 0.5 });
  expect(pb.has(8, 8)).toBe(true);
  expect(pb.has(0, 0)).toBe(false);
  expect(ramp).toContain(pb.colorAt(8, 8));
});
