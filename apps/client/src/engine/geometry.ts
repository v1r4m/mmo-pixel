import type { BufferGeometry } from 'three/webgpu';
import { BoxGeometry, PlaneGeometry } from 'three/webgpu';

/** uv를 0..1에서 미터로 바꾼다. offset은 같은 재질이 나란히 설 때 무늬를 어긋나게 한다. */
function metricUv(
  geometry: BufferGeometry,
  sizes: readonly (readonly [number, number])[],
  offset: number,
): void {
  const uv = geometry.getAttribute('uv');
  const perFace = uv.count / sizes.length;
  for (let i = 0; i < uv.count; i++) {
    const [w, h] = sizes[Math.floor(i / perFace)] ?? [1, 1];
    uv.setXY(i, uv.getX(i) * w + offset, uv.getY(i) * h);
  }
}

export function plane(w: number, h: number, offset = 0): PlaneGeometry {
  const geometry = new PlaneGeometry(w, h);
  metricUv(geometry, [[w, h]], offset);
  return geometry;
}

export function box(w: number, h: number, d: number, offset = 0): BoxGeometry {
  const geometry = new BoxGeometry(w, h, d);
  // three의 면 순서: +x, -x, +y, -y, +z, -z
  metricUv(
    geometry,
    [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ],
    offset,
  );
  return geometry;
}
