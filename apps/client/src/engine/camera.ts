import { PerspectiveCamera } from 'three/webgpu';
import type { Lens, Point } from './lens.ts';
import { computeLens, FOV_DEG } from './lens.ts';

export class TexelCamera {
  readonly camera = new PerspectiveCamera(FOV_DEG, 1, 0.5, 200);

  /** 초점과 화면 크기(물리 픽셀)에 카메라를 맞춘다. 방위는 고정이라 회전은 없다. */
  aim(focus: Point, width: number, height: number, zoom = 0, pitch?: number): Lens {
    const lens = computeLens(width, height, focus, zoom, pitch);
    this.camera.position.set(lens.position.x, lens.position.y, lens.position.z);
    // updateProjectionMatrix까지 부른다
    this.camera.setViewOffset(width, height, lens.offset[0], lens.offset[1], width, height);
    return lens;
  }
}
