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
}

export function summarize(samples: readonly number[]): Timing {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  return { median: at(0.5), p95: at(0.95) };
}

/** 화면 주사율에 묶이지 않는 실제 비용을 잰다. */
export async function measure(
  renderer: WebGPURenderer,
  renderFrame: () => void,
  frames: number,
): Promise<Measurement> {
  const timer = new GPUTimer(renderer);
  const gpu: number[] = [];
  const cpu: number[] = [];
  let drawCalls = 0;
  let triangles = 0;
  const warmup = 10;
  for (let i = 0; i < frames + warmup; i++) {
    await new Promise(requestAnimationFrame);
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
  return { frames, gpu: gpu.length ? summarize(gpu) : null, cpu: summarize(cpu), drawCalls, triangles };
}
