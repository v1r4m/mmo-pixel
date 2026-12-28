import type { Seat } from '@caravan/shared';

import { CAMPER, FIRST_HOME, loadAt, ROOM, TEXELS_PER_METER } from '@caravan/shared';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  dot,
  float,
  floor,
  lights,
  mrt,
  positionLocal,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { BufferGeometry, Light, Material, Node, Object3D, UniformNode } from 'three/webgpu';
import {
  Box3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three/webgpu';
import type { Uv, Vec } from '../engine/geometry.ts';
import { box, plane, Quads } from '../engine/geometry.ts';
import { Lamp, SHADOW_ONLY } from '../engine/lamps.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';
import { furnish } from './furniture.ts';

type Item = keyof typeof CAMPER.load;

const M = 1 / TEXELS_PER_METER;
const [W, H] = CAMPER.size;
const DEPTH = CAMPER.depth * M;
/** 옆면 그림의 텍셀 자리를 차의 미터 자리로. 원점은 길 쪽 옆면의 가운데 아래 */
const X = (texel: number): number => (texel - W / 2) * M;

/** 방의 등이 쓰는 자리. `Lamp.slot` */
export const HOME_SLOTS = [0, 1, 2, 3] as const;
const INDOOR = ['wall', 'floor', 'tail-in', 'nose-in', 'furniture'] as const;

type Face = 'roof' | 'tail' | 'nose';

/** 윤곽을 따라 두른 겉껍질: 지붕, 뒷면, 앞면 */
function shell(inward = false): Record<Face, BufferGeometry> {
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
    // 안쪽을 보는 면은 도는 방향이 반대다
    const order = inward ? [ring[1], ring[0], ring[3], ring[2]] : ring;
    faces[face].add(
      (order as Vec[]).map(at) as [Vec, Vec, Vec, Vec],
      (order as Vec[]).map(uv) as [Uv, Uv, Uv, Uv],
    );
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
  /** 앞벽과 지붕을 사라지게 한다, 0..1. 천장 등이 켜지고 실내가 드러난다 */
  open(amount: number): void;
  /** 방의 재질이 받는 빛을 정한다: 하늘빛과 `HOME_SLOTS`. 바깥의 등이 벽을 뚫고 들지 않게 한다 */
  wire(sources: readonly Light[]): void;
  readonly gone: UniformNode<'float', number>;
  /** 지붕에 달린 것이 보이는 정도, 0..1 */
  readonly shown: UniformNode<'float', number>;
  /** 비가 들지 않는 자리. 차의 원점에서 잰다 */
  readonly room: Box3;
  /** 굴뚝 끝. 김을 피울 자리(차의 원점에서 잰다) */
  readonly chimney: Vec;
}

/** 4 × 4 순서표. 텍셀마다 다른 때에 사라진다 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 텍셀 단위의 디더로 지운다. gone이 0이면 온전하고 1이면 남지 않는다. haste배 빨리 끝난다 */
function dissolve(material: MeshStandardNodeMaterial, gone: UniformNode<'float', number>, haste = 1): void {
  const cell = floor(uv().mul(TEXELS_PER_METER)).mod(4);
  const order = uniformArray<'float'>(BAYER, 'float').element(dot(cell, vec2(1, 4)).toInt());
  // 문에서 먼저 열려 양 끝으로 번진다
  const door = CAMPER.door.x + CAMPER.door.w / 2;
  const away = positionLocal.x.sub(X(door)).abs().div(5).min(1);
  const turn = gone.mul(haste).mul(1.6).sub(away.mul(0.6));
  material.maskNode = turn.lessThanEqual(order.add(0.5).div(16));
}

/** 자리를 둘 가진 등. 들어가면 바깥 등이 꺼지고 안의 등으로 켜진다: 켜 두는 등의 수가 늘지 않는다 */
interface Shift {
  readonly lamp: Lamp;
  readonly out: Vec;
  readonly in: Vec;
  /** 안에서의 밝기 비율 */
  readonly level: number;
}

/** 집. 원점은 문이 있는 옆면의 가운데 아래이고, 차는 그 뒤(-z)로 놓인다 */
export async function createCamper(layout: readonly Seat[] = FIRST_HOME): Promise<Camper> {
  const names = [
    'side',
    'roof',
    'tail',
    'nose',
    'wheel',
    'load',
    'awning',
    'section',
    'wall',
    'floor',
    'tail-in',
    'nose-in',
    'furniture',
  ] as const;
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
  const rack = steel.clone();
  const glow = new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffd08a });
  const gone = uniform(0);
  for (const material of [paint.side, paint.roof, paint.tail, paint.nose, glow]) dissolve(material, gone);
  // 겹쳐 쌓은 짐은 반쯤 지우면 사선 줄로 보인다. 벽보다 먼저 치운다
  for (const material of [paint.load, paint.awning, rack]) dissolve(material, gone, 2.6);
  // 창의 불빛은 벽보다 먼저 꺼진다. 남으면 안의 가구 위에 떠 보인다
  paint.side.emissiveNode = (paint.side.emissiveNode as Node<'vec3'>).mul(gone.mul(-2).add(1).max(0));
  // 하늘빛은 지붕에 막혀 조금만 든다
  for (const name of INDOOR) paint[name].aoNode = float(0.4);
  const dark = new MeshStandardNodeMaterial({ color: 0x0c0f1a, roughness: 1 });

  const object = new Group();
  const cover = new Group();
  const inner = new Group();
  object.add(cover, inner);
  const put = (to: Object3D, geometry: BufferGeometry, material: Material, at: Vec = [0, 0, 0]): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };
  // 철물은 모아서 두 덩어리로 그린다
  const rods = { rack: [] as BufferGeometry[], steel: [] as BufferGeometry[] };
  const rod = (to: Object3D, w: number, h: number, d: number, at: Vec): void => {
    rods[to === cover ? 'rack' : 'steel'].push(box(w, h, d).translate(...at));
  };

  put(cover, plane(W * M, H * M), paint.side, [0, (H * M) / 2, 0]);
  const { roof, tail, nose } = shell();
  put(cover, roof, paint.roof);
  put(cover, tail, paint.tail);
  put(cover, nose, paint.nose);

  // 바퀴 구멍 안쪽과 차 밑
  put(object, box(266 * M, 7 * M, DEPTH - 0.5), dark, [0, 12.5 * M, -DEPTH / 2 - 0.15]);
  for (const x of CAMPER.wheels) put(object, box(40 * M, 27 * M, 0.08), dark, [X(x), 20 * M, -0.42]);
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
  const bulb = put(cover, box(0.16, 0.2, 0.12), glow, [X(186), 74 * M, 0.08]);
  bulb.castShadow = false;
  rod(cover, 0.24, 0.05, 0.2, [X(186), 78 * M, 0.1]);
  const { bed, kitchen } = CAMPER.windows;
  const shifts: Shift[] = [
    // 그림자를 드리우는 등: 문 옆에서 천장으로
    {
      lamp: new Lamp(0xffa850, 8.5, 8, true),
      out: [X(186), 68 * M, 0.8],
      in: [X(150), 90 * M, -0.85],
      level: 1.4,
    },
    // 지붕 가의 차폭등은 짐의 앞면을 비추고, 안에서는 침대 위 꼬마전구와 소파 옆 스탠드가 된다
    {
      lamp: new Lamp(0xffb878, 2.4, 4.5, false, 1),
      out: [X(78), top + 0.75, 0.55],
      in: [X(46), 84 * M, -1.9],
      level: 1.8,
    },
    {
      lamp: new Lamp(0xffb878, 2.4, 4.5, false, 2),
      out: [X(214), top + 0.75, 0.55],
      in: [X(228), 62 * M, -1.9],
      level: 1.25,
    },
    // 부엌 창으로 새던 빛은 운전석의 작은 등이 된다
    {
      lamp: new Lamp(0xffa04a, 6, 6, false, 3),
      out: [X(kitchen.x + kitchen.w / 2), (kitchen.y - 4) * M, 1.1],
      in: [X(256), 66 * M, -0.7],
      level: 0.32,
    },
  ];
  for (const { lamp, out } of shifts) {
    lamp.position.set(...out);
    object.add(lamp);
  }

  const leak = new Lamp(0xffa04a, 6, 6);
  leak.position.set(X(bed.x + bed.w / 2), (bed.y - 4) * M, 1.1);
  // 열린 방의 빛이 단면과 앞마당에 떨어진다
  const yard = new Lamp(0xffa04a, 5, 12);
  yard.position.set(X(140), 1.9, 2.2);
  object.add(leak, yard);

  // 실내
  put(inner, plane(W * M, H * M), paint.section, [0, (H * M) / 2, -0.02]);
  put(inner, plane(W * M, H * M), paint.wall, [0, (H * M) / 2, -ROOM.back * M]);
  const deck = put(inner, plane(W * M, 96 * M), paint.floor, [0, ROOM.floor * M, -50 * M]);
  deck.rotation.x = -Math.PI / 2;
  const ends = shell(true);
  put(inner, ends.tail, paint['tail-in']);
  put(inner, ends.nose, paint['nose-in']);
  put(inner, furnish(layout), paint.furniture, [X(0), 0, 0]);
  for (const x of CAMPER.wheels) put(inner, box(40 * M, M, 0.44), paint.floor, [X(x), 32.5 * M, -0.24]);
  // 천장에 매단 등
  const shine = new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffd08a });
  put(inner, box(0.02, 8 * M, 0.02), steel, [X(150), 99 * M, -0.95]).castShadow = false;
  put(inner, box(12 * M, 2 * M, 12 * M), steel, [X(150), 95 * M, -0.95]).castShadow = false;
  put(inner, box(6 * M, 4 * M, 6 * M), shine, [X(150), 92 * M, -0.95]).castShadow = false;
  for (const name of INDOOR) paint[name].shadowSide = DoubleSide;

  // 사라진 앞벽과 지붕도 빛은 막는다
  const solid = new MeshBasicNodeMaterial({ side: DoubleSide });
  const front = new Shape();
  CAMPER.profile.forEach(([x, y], i) => {
    if (i) front.lineTo(X(x), y * M);
    else front.moveTo(X(x), y * M);
  });
  const lid = put(inner, new ShapeGeometry(front), solid, [0, 0, -0.06]);
  for (const mesh of [lid, put(inner, shell().roof, solid, [0, -0.03, 0])]) mesh.layers.set(SHADOW_ONLY);

  put(cover, mergeGeometries(rods.rack), rack);
  put(object, mergeGeometries(rods.steel), steel);

  const shown = uniform(1);
  const open = (amount: number): void => {
    gone.value = amount;
    shown.value = 1 - amount;
    cover.visible = amount < 1;
    inner.visible = amount > 0;
    // 자리를 옮기는 순간에는 꺼져 있어 튀지 않는다
    const swing = Math.abs(1 - amount * 2);
    for (const { lamp, out, in: within, level } of shifts) {
      lamp.position.set(...(amount < 0.5 ? out : within));
      lamp.level = amount < 0.5 ? swing : swing * level;
    }
    leak.level = 1 - amount;
    yard.level = amount;
  };
  open(0);
  const room = new Box3(new Vector3(X(0), 0, -DEPTH), new Vector3(X(W), top, 0));
  const wire = (sources: readonly Light[]): void => {
    const inside = lights([...sources]);
    for (const name of INDOOR) paint[name].lightsNode = inside;
  };
  return { object, open, wire, shown, gone, room, chimney };
}
