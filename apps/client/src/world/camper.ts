import { CAMPER, loadAt, TEXELS_PER_METER } from '@caravan/shared';
import { float, mrt, vec3, vec4 } from 'three/tsl';
import type { Material, Node, Object3D } from 'three/webgpu';
import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Vector3,
} from 'three/webgpu';
import { box, plane } from '../engine/geometry.ts';
import { Lamp } from '../engine/lamps.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';

type Vec = readonly [x: number, y: number, z: number];
type Uv = readonly [u: number, v: number];
type Item = keyof typeof CAMPER.load;

const M = 1 / TEXELS_PER_METER;
const [W, H] = CAMPER.size;
const DEPTH = CAMPER.depth * M;
/** 옆면 그림의 텍셀 자리를 차의 미터 자리로. 원점은 길 쪽 옆면의 가운데 아래 */
const X = (texel: number): number => (texel - W / 2) * M;

/** 네모 조각들을 한 덩어리로. 꼭짓점은 왼쪽 아래부터 반시계 방향 */
class Quads {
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

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.#position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.#normal, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.#uv, 2));
    return geometry;
  }
}

type Face = 'roof' | 'tail' | 'nose';

/** 윤곽을 따라 두른 겉껍질: 지붕, 뒷면, 앞면 */
function shell(): Record<Face, BufferGeometry> {
  const faces = { roof: new Quads(), tail: new Quads(), nose: new Quads() };
  const { profile } = CAMPER;
  profile.forEach(([ax, ay], i) => {
    const [bx, by] = profile[(i + 1) % profile.length] ?? [ax, ay];
    // 바닥은 보이지 않는다
    if (ay === by && bx < ax) return;
    const face: Face = Math.abs(bx - ax) > Math.abs(by - ay) ? 'roof' : ax < W / 2 ? 'tail' : 'nose';
    const at = ([x, y, z]: Vec): Vec => [X(x), y * M, z];
    const uv = ([x, y, z]: Vec): Uv =>
      face === 'roof' ? [x * M, -z] : [face === 'tail' ? z + DEPTH : -z, y * M];
    const ring: readonly Vec[] = [
      [ax, ay, 0],
      [bx, by, 0],
      [bx, by, -DEPTH],
      [ax, ay, -DEPTH],
    ];
    faces[face].add(ring.map(at) as [Vec, Vec, Vec, Vec], ring.map(uv) as [Uv, Uv, Uv, Uv]);
  });
  return { roof: faces.roof.build(), tail: faces.tail.build(), nose: faces.nose.build() };
}

/** 짐은 같은 그림을 얇게 겹쳐 두께를 만든다. 위에서 내려다봐도 틈이 보이지 않는 간격이다 */
const SLICE = 0.08;
/** 왼쪽 끝 텍셀, 지붕 위 높이(텍셀), 앞면의 z, 겹 수 */
const LOAD: readonly (readonly [Item, x: number, y: number, z: number, slices: number])[] = [
  ['dish', 18, 0, -1.9, 1],
  ['trunk', 36, 0, -0.9, 8],
  ['crate', 62, 0, -0.7, 9],
  ['can', 66, 18, -0.8, 4],
  ['bundle', 94, 0, -0.6, 14],
  ['tire', 138, 0, -0.8, 4],
  ['cooler', 164, 0, -1, 8],
  ['plant', 194, 0, -0.8, 5],
];

function luggage(): BufferGeometry {
  const quads = new Quads();
  const h = CAMPER.loadHeight;
  const top = CAMPER.profile[5]?.[1] ?? 0;
  for (const [item, x, lift, z, slices] of LOAD) {
    const [w, u] = [CAMPER.load[item], loadAt(item)];
    for (let i = 0; i < slices; i++) {
      const [l, r, b, t] = [X(x), X(x + w), (top + lift) * M, (top + lift + h) * M];
      const back = z - i * SLICE;
      quads.add(
        [
          [l, b, back],
          [r, b, back],
          [r, t, back],
          [l, t, back],
        ],
        [
          [u * M, 0],
          [(u + w) * M, 0],
          [(u + w) * M, h * M],
          [u * M, h * M],
        ],
      );
    }
  }
  return quads.build();
}

const AWNING = { reach: 1.25, fall: 4, valance: 10, sag: 4 };

/** 차양: 비스듬한 천과 앞으로 늘어진 단 */
function awning(): BufferGeometry {
  const { x, y, w } = CAMPER.awning;
  const quads = new Quads();
  const { reach, fall, sag } = AWNING;
  const [high, low] = [y * M, (y - fall) * M];
  const hem = AWNING.valance * M;
  const slant = Math.hypot(reach, high - low);
  // 앞 모서리는 두 기둥 사이에서 처진다. 텍셀 단위로 끊어 도트의 곡선이 되게 한다
  const columns = 40;
  const belly = (along: number): number => (1 - (along * 2 - 1) ** 2) * sag;
  for (let i = 0; i < columns; i++) {
    const [from, to] = [(w * i) / columns, (w * (i + 1)) / columns];
    const [l, r] = [X(x + from), X(x + to)];
    const [ul, ur] = [from * M, to * M];
    // 천은 이웃과 꼭짓점을 나눠 틈이 없게, 단은 1텍셀 겹쳐 올린다
    quads.add(
      [
        [l, low - belly(i / columns) * M, reach],
        [r, low - belly((i + 1) / columns) * M, reach],
        [r, high, 0.02],
        [l, high, 0.02],
      ],
      [
        [ul, hem],
        [ur, hem],
        [ur, hem + slant],
        [ul, hem + slant],
      ],
    );
    const top = low - (Math.round(belly((i + 0.5) / columns)) - 1) * M;
    quads.add(
      [
        [l, top - hem, reach + 0.005],
        [r, top - hem, reach + 0.005],
        [r, top, reach + 0.005],
        [l, top, reach + 0.005],
      ],
      [
        [ul, 0],
        [ur, 0],
        [ur, hem],
        [ul, hem],
      ],
    );
  }
  return quads.build();
}

export interface Camper {
  readonly object: Group;
  /** 들어가면 사라지는 부분: 길 쪽 옆면과 지붕, 거기 달린 것 */
  readonly cover: Group;
  /** 굴뚝 끝. 김을 피울 자리(차의 원점에서 잰다) */
  readonly chimney: Vec;
}

/** 집. 원점은 문이 있는 옆면의 가운데 아래이고, 차는 그 뒤(-z)로 놓인다 */
export async function createCamper(): Promise<Camper> {
  const names = ['side', 'roof', 'tail', 'nose', 'wheel', 'load', 'awning'] as const;
  const baked = await Promise.all(
    names.map(async (name) => [name, bakedMaterial(await loadBakedMaps(`camper/${name}`))] as const),
  );
  const paint = Object.fromEntries(baked) as unknown as Record<
    (typeof names)[number],
    MeshStandardNodeMaterial
  >;
  // 천은 아래의 등불이 비쳐 은은하게 밝다
  paint.awning.emissiveNode = (paint.awning.colorNode as Node<'vec4'>).rgb.mul(vec3(0.3, 0.17, 0.08));
  const steel = new MeshStandardNodeMaterial({ color: 0x3a3f50, roughness: 0.6 });
  const dark = new MeshStandardNodeMaterial({ color: 0x0c0f1a, roughness: 1 });

  const object = new Group();
  const cover = new Group();
  object.add(cover);
  const put = (to: Object3D, geometry: BufferGeometry, material: Material, at: Vec = [0, 0, 0]): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };
  const rod = (to: Object3D, w: number, h: number, d: number, at: Vec): Mesh =>
    put(to, box(w, h, d), steel, at);

  put(cover, plane(W * M, H * M), paint.side, [0, (H * M) / 2, 0]);
  const { roof, tail, nose } = shell();
  put(cover, roof, paint.roof);
  put(object, tail, paint.tail);
  put(object, nose, paint.nose);

  // 바퀴 구멍 안쪽과 차 밑
  put(object, box(266 * M, 24 * M, DEPTH - 0.5), dark, [0, 21 * M, -DEPTH / 2 - 0.15]);
  put(object, box(250 * M, 5 * M, DEPTH - 0.8), dark, [0, 8 * M, -DEPTH / 2 - 0.2]);
  // 타이어는 무게에 눌려 1텍셀 잠긴다
  const { radius } = CAMPER.wheel;
  const tread = new CylinderGeometry(radius * M, radius * M, 0.26, 24);
  tread.rotateX(Math.PI / 2);
  for (const x of CAMPER.wheels) {
    put(object, plane(1, 1), paint.wheel, [X(x), (radius - 1) * M, -0.05]);
    for (const z of [-0.19, 0.2 - DEPTH]) put(object, tread, dark, [X(x), (radius - 1) * M, z]);
  }

  // 문 앞 디딤판
  const { door } = CAMPER;
  rod(object, 26 * M, 0.05, 0.34, [X(door.x + door.w / 2), 9 * M, 0.17]);
  for (const x of [4, door.w - 4]) rod(object, 0.05, 8 * M, 0.05, [X(door.x + x), 5 * M, 0.3]);

  // 하늘빛도 등불도 닿지 않는 자리. 차가 땅을 누르는 무게가 여기서 나온다
  const shade = (w: number, d: number, x: number, z: number, strength: number): void => {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = vec4(0.006, 0.008, 0.02, 1);
    material.opacityNode = float(strength);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, strength) });
    const mesh = new Mesh(new PlaneGeometry(w, d), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.008, z);
    object.add(mesh);
  };
  shade(272 * M, DEPTH, 0, -DEPTH / 2, 0.82);
  shade(262 * M, 0.2, 0, 0.1, 0.5);
  for (const x of CAMPER.wheels) {
    shade(36 * M, 0.34, X(x), 0.12, 0.45);
    shade(24 * M, 0.2, X(x), 0.05, 0.7);
  }
  shade(28 * M, 0.42, X(door.x + door.w / 2), 0.2, 0.5);
  for (const x of [CAMPER.awning.x + 2, CAMPER.awning.x + CAMPER.awning.w - 2])
    shade(8 * M, 0.22, X(x), AWNING.reach - 0.05, 0.55);

  // 지붕: 짐칸 난간, 짐, 굴뚝
  put(cover, luggage(), paint.load);
  const top = (CAMPER.profile[5]?.[1] ?? 0) * M;
  for (const z of [-0.35, -2.3]) {
    rod(cover, 204 * M, 0.05, 0.05, [X(126), top + 0.2, z]);
    for (let x = 26; x <= 226; x += 40) rod(cover, 0.05, 0.2, 0.05, [X(x), top + 0.1, z]);
  }
  const chimney = [X(236), top + 0.62, -1.3] as const;
  rod(cover, 0.16, 0.5, 0.16, [chimney[0], top + 0.25, chimney[2]]);
  rod(cover, 0.3, 0.07, 0.3, [chimney[0], top + 0.55, chimney[2]]);

  // 차양과 두 기둥
  const cloth = put(cover, awning(), paint.awning);
  cloth.castShadow = false;
  const { x: left, y: high, w: wide } = CAMPER.awning;
  const post = (high - AWNING.fall) * M;
  for (const x of [left + 2, left + wide - 2])
    rod(cover, 0.06, post, 0.06, [X(x), post / 2, AWNING.reach - 0.05]);

  // 문 옆의 등과 창으로 새는 빛
  const glow = new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffd08a });
  const bulb = put(cover, box(0.16, 0.2, 0.12), glow, [X(186), 74 * M, 0.08]);
  bulb.castShadow = false;
  rod(cover, 0.24, 0.05, 0.2, [X(186), 78 * M, 0.1]);
  const porch = new Lamp(0xffa850, 8.5, 8, true);
  porch.position.set(X(186), 68 * M, 0.8);
  cover.add(porch);
  const { bed, kitchen } = CAMPER.windows;
  for (const pane of [bed, kitchen]) {
    const leak = new Lamp(0xffa04a, 6, 6);
    leak.position.set(X(pane.x + pane.w / 2), (pane.y - 4) * M, 1.1);
    cover.add(leak);
  }
  // 지붕 가의 차폭등. 짐의 앞면을 비춘다
  for (const x of [78, 214]) {
    const marker = new Lamp(0xffb878, 2.4, 4.5);
    marker.position.set(X(x), top + 0.75, 0.55);
    cover.add(marker);
  }
  return { object, cover, chimney };
}
