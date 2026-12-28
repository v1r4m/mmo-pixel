import { TexelCamera } from './engine/camera.ts';
import { clock } from './engine/clock.ts';
import type { Lens, Point } from './engine/lens.ts';
import { onTexels, PITCH_DEG } from './engine/lens.ts';
import type { Measurement } from './engine/measure.ts';
import { measure } from './engine/measure.ts';
import { parseParams } from './engine/params.ts';
import { createPicture } from './engine/pipeline.ts';
import type { Tier } from './engine/quality.ts';
import { QUALITY, TierPicker } from './engine/quality.ts';
import type { Backend } from './engine/renderer.ts';
import { createSurface } from './engine/renderer.ts';
import { STAGES } from './scenes/index.ts';

declare global {
  interface Window {
    /** 캡처 도구가 읽는 상태 */
    __caravan?:
      | {
          backend: Backend;
          lens: Lens;
          frames: number;
          tier: Tier;
          measure(frames: number): Promise<Measurement>;
        }
      | { error: string };
  }
}

const SPEED = 3;
/** 실내로 들어가는 데 걸리는 시간, 초 */
const ENTER = 0.4;
const ease = (v: number): number => v * v * (3 - 2 * v);

const between1 = (a: number, b: number, f: number): number => a + (b - a) * f;
const between = (a: Point, b: Point, f: number): Point => ({
  x: between1(a.x, b.x, f),
  y: between1(a.y, b.y, f),
  z: between1(a.z, b.z, f),
});

async function start(host: HTMLElement): Promise<void> {
  const params = parseParams(location.search);
  const factory = STAGES[params.scene];
  if (!factory) throw new Error(`장면 없음: ${params.scene}. 가능한 값: ${Object.keys(STAGES).join(', ')}`);
  const { renderer, backend, size } = await createSurface(host, params.forceWebGL);
  renderer.shadowMap.enabled = true;
  const stage = await factory(params);
  const view = new TexelCamera();
  const around = stage.fog && stage.air && { fog: stage.fog, air: stage.air };
  const paint = (tier: Tier) => {
    stage.mirror?.resolution(QUALITY[tier].mirror, view.camera);
    return createPicture(renderer, stage.scene, view.camera, params.view, QUALITY[tier], around);
  };
  const picker = params.quality === 'auto' ? new TierPicker() : undefined;
  let tier: Tier = params.quality === 'auto' ? 'high' : params.quality;
  let picture = paint(tier);
  const { room } = stage;
  const outside = { ...stage.focus, ...params.focus };
  const within = room && { ...room.focus, ...params.focus };
  let inside = room ? params.inside : 0;
  let entering = inside > 0;

  const held = new Set<string>();
  addEventListener('keydown', (e) => {
    held.add(e.code);
    if (e.code === 'KeyE' && room && !e.repeat) entering = !entering;
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  const axis = (minus: string, plus: string): number => Number(held.has(plus)) - Number(held.has(minus));

  const began = performance.now();
  let last = began;
  let drawn = 0;
  const renderFrame = (): Lens => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (params.frozenAt === null)
      inside = Math.min(1, Math.max(0, inside + (dt / ENTER) * (entering ? 1 : -1)));
    const near = ease(inside);
    const walk = (within && entering ? within : outside) as { x: number; z: number };
    walk.x += axis('KeyA', 'KeyD') * SPEED * dt;
    walk.z += axis('KeyW', 'KeyS') * SPEED * dt;
    const focus = between(outside, within ?? outside, near);
    room?.open(inside);
    const t = params.frozenAt ?? (now - began) / 1000;
    clock.value = t;
    stage.update?.(t);
    // 첫 두 프레임은 둘 다 그려야 빈 그림자 지도가 보이지 않는다
    const all = drawn < 2 || !QUALITY[tier].shareShadows;
    stage.air?.update(focus, all || drawn % 2 === 0);
    stage.lamps?.update(focus, all || drawn % 2 === 1);
    drawn++;
    const lens = view.aim(
      QUALITY[tier].tiny ? onTexels(focus) : focus,
      size.width,
      size.height,
      // 작은 그림을 늘리는 단계에서는 배율이 정수여야 한다
      QUALITY[tier].tiny ? Math.round(near) : near,
      between1(stage.pitch ?? PITCH_DEG, room?.pitch ?? 0, near),
    );
    picture.render(lens, size.width, size.height);
    return lens;
  };

  let frames = 0;
  const loop = (): void => {
    const before = last;
    const lens = renderFrame();
    if (picker?.push(last - before)) {
      tier = picker.tier;
      picture.dispose();
      picture = paint(tier);
      console.info(`품질을 ${tier}로 낮춘다`);
    }
    window.__caravan = { backend, lens, frames: ++frames, tier, measure: measureAlone };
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
