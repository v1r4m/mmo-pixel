/** 실제 브라우저 화면에서 초점 평면의 1텍셀이 정확히 k × k 픽셀인지 한 픽셀씩 대조한다. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../bake/kit/png.ts';
import { withPage } from './browser.ts';

const ROOT = join(import.meta.dirname, '../..');
const OUT = join(ROOT, 'shots');
const TEXELS_PER_METER = 32;
/** 색공간 왕복 반올림 */
const TOLERANCE = 2;

const VIEWS = [
  { width: 1280, height: 720, k: 2 },
  { width: 1920, height: 1080, k: 3 },
  { width: 2560, height: 1440, k: 4 },
  { width: 1727, height: 963, k: 3 },
  { width: 960, height: 540, dpr: 2, k: 3 },
];
/** 인자로 하나만 고르면 두 백엔드를 동시에 돌릴 수 있다 */
const BACKENDS = process.argv[2] ? [process.argv[2]] : ['webgpu', 'webgl2'];
const FOCI = ['x=1&y=1.25', 'x=0.377&y=1.113'];

interface State {
  backend: string;
  lens: { scale: number; center: [number, number]; focus: { x: number; y: number } };
}

const texture = decodePng(readFileSync(join(ROOT, 'assets/baked/test/grid_a.png')));
mkdirSync(OUT, { recursive: true });
let failed = false;

await withPage(async (page) => {
  for (const backend of BACKENDS) {
    for (const view of VIEWS) {
      for (const [n, focus] of FOCI.entries()) {
        await page.open(`/?scene=texel&${focus}${backend === 'webgl2' ? '&webgl2' : ''}`, view);
        const state = await page.evaluate<State>('window.__caravan');
        const png = await page.screenshot();
        const shot = decodePng(png);
        const dpr = view.dpr ?? 1;
        const label = `${backend} ${view.width * dpr}x${view.height * dpr}${dpr > 1 ? ` @${dpr}` : ''} #${n}`;
        writeFileSync(join(OUT, `texel-${label.replace(/[ @#]+/g, '-')}.png`), png);

        const { center, focus: at } = state.lens;
        const ppm = TEXELS_PER_METER * view.k;
        const left = Math.round(center[0] - at.x * ppm);
        const bottom = Math.round(center[1] + at.y * ppm);
        let bad = 0;
        let seen = 0;
        for (let y = 0; y < texture.h * view.k; y++) {
          for (let x = 0; x < texture.w * view.k; x++) {
            const sx = left + x;
            const sy = bottom - texture.h * view.k + y;
            if (sx < 0 || sy < 0 || sx >= shot.w || sy >= shot.h) continue;
            seen++;
            const t = (Math.floor(y / view.k) * texture.w + Math.floor(x / view.k)) * 4;
            const s = (sy * shot.w + sx) * 4;
            const off = [0, 1, 2].some(
              (c) => Math.abs((texture.data[t + c] ?? 0) - (shot.data[s + c] ?? 0)) > TOLERANCE,
            );
            if (off) bad++;
          }
        }
        const whole = seen === texture.w * texture.h * view.k ** 2;
        const sized = shot.w === view.width * dpr && shot.h === view.height * dpr;
        const ok =
          bad === 0 &&
          whole &&
          sized &&
          state.backend === backend &&
          state.lens.scale === view.k &&
          !page.problems.length;
        failed ||= !ok;
        console.log(`${ok ? '통과' : '실패'}  ${label}  k=${state.lens.scale}  다른 픽셀 ${bad}/${seen}`);
        for (const p of page.problems) console.log(`      ${p}`);
        if (state.backend !== backend) console.log(`      백엔드가 ${state.backend}로 시작됨`);
      }
    }
  }
});
process.exitCode = failed ? 1 : 0;
