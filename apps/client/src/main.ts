import { TexelCamera } from './engine/camera.ts';
import type { Lens } from './engine/lens.ts';
import type { Backend } from './engine/renderer.ts';
import { createSurface } from './engine/renderer.ts';
import { createTexelTest } from './scenes/texelTest.ts';

declare global {
  interface Window {
    /** 캡처 도구가 읽는 상태 */
    __caravan?: { backend: Backend; lens: Lens; frames: number } | { error: string };
  }
}

const SPEED = 3;

async function start(host: HTMLElement): Promise<void> {
  // ?webgl2 로 폴백 강제, ?x=&y=&z= 로 시작 초점 지정
  const query = new URLSearchParams(location.search);
  const { renderer, backend, size } = await createSurface(host, query.has('webgl2'));
  const scene = await createTexelTest();
  const view = new TexelCamera();
  const focus = {
    x: Number(query.get('x') ?? 1),
    y: Number(query.get('y') ?? 1.25),
    z: Number(query.get('z') ?? 0),
  };

  const held = new Set<string>();
  addEventListener('keydown', (e) => held.add(e.code));
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  const axis = (minus: string, plus: string): number => Number(held.has(plus)) - Number(held.has(minus));

  let last = performance.now();
  let frames = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    focus.x += axis('KeyA', 'KeyD') * SPEED * dt;
    focus.z += axis('KeyW', 'KeyS') * SPEED * dt;
    const lens = view.aim(focus, size.width, size.height);
    renderer.render(scene, view.camera);
    window.__caravan = { backend, lens, frames: ++frames };
  });
}

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app이 없다');
start(app).catch((cause: unknown) => {
  console.error(cause);
  window.__caravan = { error: String(cause) };
  app.textContent = '화면을 시작하지 못했습니다. WebGPU나 WebGL2를 지원하는 최신 브라우저가 필요합니다.';
});
