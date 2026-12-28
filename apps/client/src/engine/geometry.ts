import { BoxGeometry, BufferGeometry, Float32BufferAttribute, PlaneGeometry, Vector3 } from 'three/webgpu';

export type Vec = readonly [x: number, y: number, z: number];
export type Uv = readonly [u: number, v: number];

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

/** 네모 조각들을 한 덩어리로. 꼭짓점은 왼쪽 아래부터 반시계 방향 */
export class Quads {
  readonly #position: number[] = [];
  readonly #normal: number[] = [];
  readonly #uv: number[] = [];

  add(corners: readonly [Vec, Vec, Vec, Vec], uvs: readonly [Uv, Uv, Uv, Uv]): void {
    const [a, b, , d] = corners.map((c) => new Vector3(...c)) as [Vector3, Vector3, Vector3, Vector3];
    const normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const i of [0, 1, 2, 0, 2, 3] as const) {
      this.#position.push(...corners[i]);
      this.#normal.push(normal.x, normal.y, normal.z);
      this.#uv.push(...uvs[i]);
    }
  }

  /** 지금까지 담은 꼭짓점의 수 */
  get size(): number {
    return this.#position.length / 3;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.#position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.#normal, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.#uv, 2));
    return geometry;
  }
}
