import { WebGPURenderer } from 'three/webgpu';

export type Backend = 'webgpu' | 'webgl2';

export interface Surface {
  readonly renderer: WebGPURenderer;
  readonly backend: Backend;
  /** 물리 픽셀 */
  readonly size: { width: number; height: number };
}

/** WebGPU로 시작하고, 안 되면 three가 WebGL2로 바꾼다. 캔버스 1픽셀은 항상 화면의 물리 픽셀 1개다. */
export async function createSurface(host: HTMLElement, forceWebGL = false): Promise<Surface> {
  const renderer = new WebGPURenderer({ antialias: false, forceWebGL });
  await renderer.init();
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  host.append(canvas);

  const size = { width: 0, height: 0 };
  const resize = (width: number, height: number): void => {
    size.width = Math.max(1, width);
    size.height = Math.max(1, height);
    renderer.setSize(size.width, size.height, false);
  };
  /** 배율이 소수(125% 등)면 CSS 크기 × dpr이 1픽셀 틀릴 수 있어, 브라우저가 준 물리 크기가 있으면 그것을 쓴다 */
  const measure = (exact?: ResizeObserverSize): void => {
    const box = host.getBoundingClientRect();
    const pick = (css: number, device = Number.NaN): number => {
      const guess = Math.round(css * devicePixelRatio);
      // 화면 배율을 흉내 내는 개발자 도구에서는 물리 크기가 CSS 크기로 잘못 온다
      return Math.abs(device - guess) <= 1 ? device : guess;
    };
    resize(pick(box.width, exact?.inlineSize), pick(box.height, exact?.blockSize));
  };
  measure();

  const observer = new ResizeObserver(([entry]) => measure(entry?.devicePixelContentBoxSize?.[0]));
  try {
    observer.observe(host, { box: 'device-pixel-content-box' });
  } catch {
    observer.observe(host); // Safari
  }

  const isWebGPU = 'isWebGPUBackend' in renderer.backend;
  return { renderer, backend: isWebGPU ? 'webgpu' : 'webgl2', size };
}
