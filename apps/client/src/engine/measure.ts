import type { WebGPURenderer } from 'three/webgpu';
import { GPUTimer } from 'three/webgpu';

export interface Timing {
  readonly median: number;
  readonly p95: number;
}

export interface Measurement {
  readonly frames: number;
  /** 첫 패스 시작부터 마지막 패스 끝까지, ms. 브라우저가 지원하지 않으면 null */
  readonly gpu: Timing | null;
  /** 그리기 명령을 만드는 스크립트 시간, ms */
  readonly cpu: Timing;
  readonly drawCalls: number;
  readonly triangles: number;
  /** 텍스처와 그림 버퍼가 차지하는 메모리, MB */
  readonly textureMb: number;
}

export function summarize(samples: readonly number[]): Timing {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  return { median: at(0.5), p95: at(0.95) };
}

/**
 * screen: 화면 주기에 맞춰 그린다. 실제로 겪는 값이지만, 쉬는 동안 기기가 클럭을 낮추면 같은 일도 두 배까지 느리게 잰다.
 * busy: 쉬지 않고 이어 그린다. 코드를 견줄 때 쓴다.
 */
export type Pace = 'screen' | 'busy';

/** 한 화면을 만드는 비용을 잰다 */
export async function measure(
  renderer: WebGPURenderer,
  renderFrame: () => void,
  frames: number,
  pace: Pace = 'screen',
): Promise<Measurement> {
  const timer = new GPUTimer(renderer);
  const gpu: number[] = [];
  const cpu: number[] = [];
  let drawCalls = 0;
  let triangles = 0;
  const warmup = 10;
  for (let i = 0; i < frames + warmup; i++) {
    if (pace === 'screen') await new Promise(requestAnimationFrame);
    // three는 프레임 번호가 바뀌어야 장면을 다시 그린다. 화면 주기를 기다리지 않으면 직접 넘긴다
    else renderer.updateFrame();
    timer.begin();
    const start = performance.now();
    renderFrame();
    const spent = performance.now() - start;
    // three가 다음 화면 갱신 때 0으로 되돌리므로 기다리기 전에 읽는다
    ({ drawCalls, triangles } = renderer.info.render);
    const result = await timer.end();
    if (i < warmup) continue;
    cpu.push(spent);
    if (result) gpu.push(result.delta);
  }
  return {
    frames,
    gpu: gpu.length ? summarize(gpu) : null,
    cpu: summarize(cpu),
    drawCalls,
    triangles,
    textureMb: renderer.info.memory.texturesSize / 2 ** 20,
  };
}
