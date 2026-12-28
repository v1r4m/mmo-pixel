/**
 * 기준 장면 캡처.
 *   pnpm shot <id|all> [--view final,albedo,normal,light] [--size 1920x1080] [--webgl2] [--quality high|mid|low] [--measure 120 [--pace busy|screen]] [--twice]
 * 결과: shots/<id>-<보기>[-webgl2][-mid|-low].png. 콘솔 오류나 경고가 있으면 실패한다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { decodePng } from '../bake/kit/png.ts';
import { withPage } from './browser.ts';
import { SHOTS } from './scenes.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    view: { type: 'string', default: 'final,albedo,normal,light' },
    size: { type: 'string', default: '1920x1080' },
    webgl2: { type: 'boolean', default: false },
    quality: { type: 'string', default: 'high' },
    measure: { type: 'string', default: '0' },
    pace: { type: 'string', default: 'busy' },
    twice: { type: 'boolean', default: false },
  },
});

const wanted = positionals.length ? positionals : ['all'];
const shots = wanted.includes('all') ? SHOTS : SHOTS.filter((s) => wanted.includes(s.id));
const unknown = wanted.filter((id) => id !== 'all' && !SHOTS.some((s) => s.id === id));
const [width = 0, height = 0] = values.size.split('x').map(Number);
if (unknown.length || !(width > 0 && height > 0)) {
  console.error(unknown.length ? `장면 없음: ${unknown.join(', ')}` : `크기 형식 오류: ${values.size}`);
  console.error(`가능한 장면: all, ${SHOTS.map((s) => s.id).join(', ')}`);
  process.exit(2);
}

const ROOT = join(import.meta.dirname, '../..');
const OUT = join(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });
const backend = values.webgl2 ? 'webgl2' : 'webgpu';
const ms = (t: { median: number; p95: number }): string => `${t.median.toFixed(2)} / ${t.p95.toFixed(2)}ms`;
let failed = false;

await withPage(async (page) => {
  for (const shot of shots) {
    const views = values.view.split(',');
    for (const view of views) {
      const query = new URLSearchParams({
        scene: shot.scene,
        view,
        hour: String(shot.hour),
        weather: shot.weather,
        seed: String(shot.seed),
        t: String(shot.t),
        quality: values.quality,
      });
      for (const [axis, value] of Object.entries(shot.focus ?? {})) query.set(axis, String(value));
      if (shot.hero) query.set('hero', shot.hero);
      if (shot.layout) query.set('layout', shot.layout);
      if (shot.paint) query.set('paint', shot.paint);
      if (shot.exterior) query.set('exterior', shot.exterior);
      if (shot.crowd) query.set('crowd', String(shot.crowd));
      if (shot.lodgers) query.set('lodgers', String(shot.lodgers));
      if (shot.camps) query.set('camps', String(shot.camps));
      if (shot.riding) query.set('riding', '');
      if (shot.inside !== undefined) query.set('inside', String(shot.inside));
      if (values.webgl2) query.set('webgl2', '');

      await page.open(`/?${query}`, { width, height });
      const png = await page.screenshot();
      const file = join(
        OUT,
        `${shot.id}-${view}${values.webgl2 ? '-webgl2' : ''}${values.quality === 'high' ? '' : `-${values.quality}`}.png`,
      );
      writeFileSync(file, png);

      const faults = [...page.problems];
      const actual = await page.evaluate<string>('window.__caravan.backend');
      if (actual !== backend) faults.push(`백엔드가 ${backend}가 아니라 ${actual}로 시작됨`);
      if (values.twice) {
        await page.open(`/?${query}`, { width, height });
        const [a, b] = [decodePng(png), decodePng(await page.screenshot())];
        let differ = 0;
        for (let i = 0; i < a.data.length; i += 4) {
          if ([0, 1, 2].some((c) => a.data[i + c] !== b.data[i + c])) differ++;
        }
        if (differ || a.data.length !== b.data.length) faults.push(`두 번 찍은 그림이 다름: ${differ}픽셀`);
      }
      failed ||= faults.length > 0;
      console.log(`${faults.length ? '실패' : '통과'}  ${relative(ROOT, file)}`);
      for (const f of faults) console.log(`      ${f}`);

      if (view === 'final' && Number(values.measure) > 0) {
        const m = await page.evaluate<{
          gpu: { median: number; p95: number } | null;
          cpu: { median: number; p95: number };
          drawCalls: number;
          triangles: number;
          textureMb: number;
        }>(`window.__caravan.measure(${Number(values.measure)}, '${values.pace}')`);
        const gpu = m.gpu ? ms(m.gpu) : '측정 불가';
        console.log(
          `      GPU ${gpu} · CPU ${ms(m.cpu)} (중앙값 / p95) · 그리기 ${m.drawCalls} · 삼각형 ${m.triangles} · 텍스처 ${m.textureMb.toFixed(0)}MB`,
        );
      }
    }
  }
});
process.exitCode = failed ? 1 : 0;
