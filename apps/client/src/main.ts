import { TexelCamera } from './engine/camera.ts';
import { clock } from './engine/clock.ts';
import type { Lens } from './engine/lens.ts';
import type { Measurement } from './engine/measure.ts';
import { measure } from './engine/measure.ts';
import { parseParams } from './engine/params.ts';
import { createPipeline } from './engine/pipeline.ts';
import type { Backend } from './engine/renderer.ts';
import { createSurface } from './engine/renderer.ts';
import { STAGES } from './scenes/index.ts';

declare global {
  interface Window {
    /** 캡처 도구가 읽는 상태 */
    __caravan?:
      | { backend: Backend; lens: Lens; frames: number; measure(frames: number): Promise<Measurement> }
      | { error: string };
  }
}

const SPEED = 3;

async function start(host: HTMLElement): Promise<void> {
  const params = parseParams(location.search);
  const factory = STAGES[params.scene];
  if (!factory) throw new Error(`장면 없음: ${params.scene}. 가능한 값: ${Object.keys(STAGES).join(', ')}`);
  const { renderer, backend, size } = await createSurface(host, params.forceWebGL);
  renderer.shadowMap.enabled = true;
  const stage = await factory(params);
  const view = new TexelCamera();
  stage.mirror?.watch(view.camera);
  const pipeline = createPipeline(renderer, stage.scene, view.camera, params.view, stage.fog);
  const focus = { ...stage.focus, ...params.focus };

  const held = new Set<string>();
  addEventListener('keydown', (e) => held.add(e.code));
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  const axis = (minus: string, plus: string): number => Number(held.has(plus)) - Number(held.has(minus));

  const began = performance.now();
  let last = began;
  const renderFrame = (): Lens => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    focus.x += axis('KeyA', 'KeyD') * SPEED * dt;
    focus.z += axis('KeyW', 'KeyS') * SPEED * dt;
    const t = params.frozenAt ?? (now - began) / 1000;
    clock.value = t;
    stage.update?.(t);
    stage.air?.update(focus);
    stage.lamps?.update(focus);
    const lens = view.aim(focus, size.width, size.height);
    pipeline.render();
    return lens;
  };

  let frames = 0;
  const loop = (): void => {
    const lens = renderFrame();
    window.__caravan = { backend, lens, frames: ++frames, measure: measureAlone };
  };
  const measureAlone = async (count: number): Promise<Measurement> => {
    await renderer.setAnimationLoop(null);
    try {
      return await measure(renderer, renderFrame, count);
    } finally {
      await renderer.setAnimationLoop(loop);
    }
  };
  await renderer.setAnimationLoop(loop);
}

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app이 없다');
start(app).catch((cause: unknown) => {
  console.error(cause);
  window.__caravan = { error: String(cause) };
  app.textContent = '화면을 시작하지 못했습니다. WebGPU나 WebGL2를 지원하는 최신 브라우저가 필요합니다.';
});
