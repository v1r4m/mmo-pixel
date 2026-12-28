import type { Exterior, Paint, Seat, Stock } from '@caravan/shared';
import { CAMPER, FIRST_HOME, painted, ROOM, stick, TEXELS_PER_METER } from '@caravan/shared';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cos,
  float,
  floor,
  lights,
  min,
  mix,
  modelWorldMatrix,
  mrt,
  positionLocal,
  select,
  sin,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { BufferGeometry, Light, Material, Node, Object3D, Texture, UniformNode } from 'three/webgpu';
import {
  Box3,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
  RGBAFormat,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three/webgpu';
import { ditherOrder, stepAside } from '../engine/dither.ts';
import type { Uv, Vec } from '../engine/geometry.ts';
import { box, plane, Quads } from '../engine/geometry.ts';
import { Lamp, SHADOW_ONLY } from '../engine/lamps.ts';
import { bakedMaterial, loadBakedMaps, texels } from '../engine/textures.ts';
import type { Skin } from './coat.ts';
import { Canvas, loadSkin, loadStock } from './coat.ts';
import type { Glow } from './furniture.ts';
import { CUT, furnish, glowsOf, MARK, outline } from './furniture.ts';
import type { Pane, Shadow, Wardrobe } from './shade.ts';
import { cast, codeOf, PANE, paneOf } from './shade.ts';
import type { Hung } from './yard.ts';
import { luggage, STRANDS, shades, strand, washed, yard } from './yard.ts';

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

const AWNING = { reach: 1.25, fall: 4, valance: 10, sag: 4 };

/** 차양: 비스듬한 천과 앞으로 늘어진 단 */
function awning(): BufferGeometry {
  const { x, y, w } = CAMPER.awning;
  const quads = new Quads();
  const { reach, fall, sag } = AWNING;
  const [high, low] = [y * M, (y - fall) * M];
  const hem = AWNING.valance * M;
  const slant = Math.hypot(reach, high - low);
  // 앞 모서리는 두 기둥 사이에서 처진다
  const columns = 40;
  const belly = (along: number): number => (1 - (along * 2 - 1) ** 2) * sag;
  for (let i = 0; i < columns; i++) {
    const [from, to] = [(w * i) / columns, (w * (i + 1)) / columns];
    const [l, r] = [X(x + from), X(x + to)];
    const [ul, ur] = [from * M, to * M];
    // 천과 단이 같은 앞 모서리를 나눠 가져 틈도 턱도 없다
    const [edgeL, edgeR] = [low - belly(i / columns) * M, low - belly((i + 1) / columns) * M];
    quads.add(
      [
        [l, edgeL, reach],
        [r, edgeR, reach],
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
    quads.add(
      [
        [l, edgeL - hem, reach],
        [r, edgeR - hem, reach],
        [r, edgeR, reach],
        [l, edgeL, reach],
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

/** 여덟 텍셀마다 한 줄씩 긋는 빗금. 성글어야 밑의 재질이 읽힌다 */
const stripes = (at: Node<'vec2'>): Node<'bool'> => at.x.add(at.y).mod(8).lessThan(1);
/** 든 것을 바닥에서 띄우는 높이, 텍셀 */
const RAISED = 3;

/** 꾸미는 동안 도드라져 보이는 가구들. 첫째의 둘레에 자리를 표시한다 */
export interface Hand {
  readonly marked: readonly Seat[];
  readonly tone: keyof typeof TONES;
}
/** aim: 가리킨 것, fine: 놓을 수 있다, wrong: 놓을 수 없다. 든 것은 방에 없는 차가운 빛이라 가리킨 것과 다르게 보인다 */
const TONES = { aim: 0xffe2b8, fine: 0x8ff0ff, wrong: 0xff3b30 } as const;

export interface Camper {
  readonly object: Group;
  readonly dress: Dress;
  readonly shade: Shade;
  /** 앞벽과 지붕을 사라지게 한다, 0..1. 천장 등이 켜지고 실내가 드러난다 */
  open(amount: number): void;
  /** 달려온 만큼 바퀴를 굴리고 디딤판을 접는다. 서 있으면 비운다 */
  drive(metres: number | undefined): void;
  /** 방의 가구를 바꾼다. 가구의 빛도 따라간다. 같은 배치면 아무 일도 하지 않는다 */
  furnish(layout: readonly Seat[], hand?: Hand): void;
  /** 방의 재질이 받는 빛을 정한다: 하늘빛과 `HOME_SLOTS`. 바깥의 등이 벽을 뚫고 들지 않게 한다 */
  wire(sources: readonly Light[]): void;
  readonly gone: UniformNode<'float', number>;
  /** 지붕에 달린 것이 보이는 정도, 0..1 */
  readonly shown: UniformNode<'float', number>;
  /** 비가 들지 않는 자리. 차의 원점에서 잰다 */
  readonly room: Box3;
  readonly lamps: readonly Lamp[];
}

/** 텍셀 단위의 디더로 지운다. gone이 0이면 온전하고 1이면 남지 않는다. haste배 빨리 끝난다 */
function dissolve(material: MeshStandardNodeMaterial, gone: UniformNode<'float', number>, haste = 1): void {
  // 문에서 먼저 열려 양 끝으로 번진다
  const door = CAMPER.door.x + CAMPER.door.w / 2;
  const away = positionLocal.x.sub(X(door)).abs().div(5).min(1);
  const turn = gone.mul(haste).mul(3).sub(away.mul(2));
  material.maskNode = turn.lessThanEqual(ditherOrder());
}

/** 자리를 둘 가진 등. 들어가면 바깥 등이 꺼지고 안의 등으로 켜진다: 켜 두는 등의 수가 늘지 않는다 */
interface Shift {
  readonly lamp: Lamp;
  readonly out: Vec;
  /** 없으면 안에서는 켜지 않는다 */
  in: Vec | undefined;
  /** 안에서의 밝기 비율 */
  level: number;
}

type Paintwork<Id extends string> = Readonly<Record<Id, MeshStandardNodeMaterial>>;

async function load<Id extends string>(names: readonly Id[]): Promise<Paintwork<Id>> {
  const baked = await Promise.all(
    names.map(async (name) => [name, bakedMaterial(await loadBakedMaps(`camper/${name}`))] as const),
  );
  return Object.fromEntries(baked) as unknown as Paintwork<Id>;
}

function put(to: Object3D, geometry: BufferGeometry, material: Material, at: Vec = [0, 0, 0]): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.castShadow = mesh.receiveShadow = true;
  to.add(mesh);
  return mesh;
}

/** 바퀴의 그림을 돌린다. 판을 돌리면 도트가 기울어지므로, 제자리의 텍셀마다 돌린 자리의 색을 집는다 */
function roll(material: MeshStandardNodeMaterial, map: Texture, spin: UniformNode<'float', number>): void {
  const { width, height } = map.image as { width: number; height: number };
  const size = vec2(width, height);
  const from = floor(uv().mul(TEXELS_PER_METER)).add(0.5).sub(size.div(2));
  const [c, s] = [cos(spin), sin(spin)];
  const turned = vec2(from.x.mul(c).add(from.y.mul(s)), from.y.mul(c).sub(from.x.mul(s)));
  const seen = texture(
    map,
    floor(turned.add(size.div(2)))
      .add(0.5)
      .div(size),
  ).level(float(0)) as unknown as Node<'vec4'>;
  const still = material.colorNode as Node<'vec4'>;
  // 돌린 모서리는 그림 밖을 집는다. 윤곽은 둥글어 돌려도 같다
  material.colorNode = select(spin.equal(0), still, vec4(seen.rgb, still.a));
}

/** 옆면. 녹과 창 안의 살림이 다르다 */
const SIDES = ['side', 'side-2', 'side-3'] as const;
const COATED = [...SIDES, 'tail', 'nose', 'awning'] as const;
type CoatedId = (typeof COATED)[number];
/** 서로 다른 차의 수 */
export const MAKES = SIDES.length;
/** 어닝의 천. 차례는 `Exterior.awning`에서 1을 뺀 것 */
const CLOTHS = ['awning', 'awning-2', 'awning-3', 'awning-4', 'awning-5'] as const;

/** 차 한 대의 겉모습. make는 0부터 `MAKES` 앞까지 */
export interface Livery {
  readonly make: number;
  readonly paint: Paint;
  readonly exterior: Exterior;
  /** 앞에 나눔 상자가 있으면, 든 것이 있는지 */
  readonly box?: boolean | undefined;
}

/** 겉모습을 갈아입힌다: 색, 데칼, 바깥에 둔 것 */
export type Dress = (livery: Livery) => void;

/** 창에 사람들의 그늘을 드리운다. */
export type Shade = (shadows: readonly Shadow[], wardrobe: Wardrobe) => void;

/** 창의 밝기, 0..1. 닫힌 차에만 듣는다 */
export function glimmer(van: Object3D, lit: number): void {
  van.traverse((o) => {
    o.userData.lit = lit;
  });
}

const OUTSIDE = ['roof', 'wheel', 'load', 'yard'] as const;
const ROOF = (CAMPER.profile[5]?.[1] ?? 0) * M;
/** 굴뚝 끝 */
export const CHIMNEY: Vec = [X(236), ROOF + 0.62, -1.3];

/** 모든 차가 함께 쓰는 그림 */
interface Kit {
  readonly paint: Paintwork<(typeof OUTSIDE)[number]>;
  readonly skins: Readonly<Record<CoatedId, Skin>>;
  readonly cloths: readonly Skin[];
  readonly stock: Stock;
  /** 옆면마다 창에 그늘이 앉는 자리 */
  readonly panes: readonly Pane[];
}

async function loadKit(): Promise<Kit> {
  const [paint, stock, cloths, ...skins] = await Promise.all([
    load(OUTSIDE),
    loadStock(),
    Promise.all(CLOTHS.map(loadSkin)),
    ...COATED.map(loadSkin),
  ]);
  const all = Object.fromEntries(COATED.map((id, i) => [id, skins[i]])) as Kit['skins'];
  return { paint, stock, cloths, skins: all, panes: SIDES.map((id) => paneOf(all[id].glow)) };
}

/** 바깥 꾸밈에 따라 바뀌는 것. furled는 말아 둔 어닝, shade는 마당의 그늘 */
type Part = 'load' | 'awning' | 'furled' | 'yard' | 'strand' | 'shade';

/** 창에 진 그늘의 색과 발광. 머리와 옷의 어두운 데부터 얼굴처럼 밝은 데까지 */
const GLOOM = {
  a: [new Color(0x24161a), new Color(0x6a3a2c)],
  e: [new Color(0x1a0d0c), new Color(0x5c301c)],
} as const;
const tone = ({ r, g, b }: Color): Node<'vec3'> => vec3(r, g, b);

/** 차 한 대의 칠한 재질들. 옆면 셋은 그림 한 장을 나눠 쓴다: 한 번에 하나만 보인다 */
function bodywork({ skins, cloths, stock, panes }: Kit, gone?: UniformNode<'float', number>) {
  const sheets = {
    side: new Canvas(skins.side.base),
    tail: new Canvas(skins.tail.base),
    nose: new Canvas(skins.nose.base),
    awning: new Canvas(skins.awning.base),
  };
  const wash = new Canvas(skins.side.base);
  const washing = texels(wash.texture, uv().mul(vec2(TEXELS_PER_METER / W, TEXELS_PER_METER / H))).rgb;
  /** 어닝에 비치는 등. 천의 그림과 같은 자리를 쓴다 */
  const tint = new Canvas(skins.awning.base);
  const { width: cw, height: ch } = tint.texture.image as { width: number; height: number };
  const tinting = texels(tint.texture, uv().mul(vec2(TEXELS_PER_METER / cw, TEXELS_PER_METER / ch))).rgb;
  // 멀리 선 차의 창은 덜 밝다. 눈이 가까운 차로 먼저 간다
  const lit = uniform(1).onObjectUpdate(({ object }) => (object?.userData.lit as number | undefined) ?? 1);
  const dusk = new Uint8Array(PANE.w * PANE.h * 4);
  const dusky = new DataTexture(dusk, PANE.w, PANE.h, RGBAFormat);
  dusky.magFilter = dusky.minFilter = LinearFilter;
  dusky.unpackAlignment = 1;
  dusky.needsUpdate = true;
  const shaded = texels(
    dusky,
    uv().mul(TEXELS_PER_METER).sub(vec2(PANE.x, PANE.y)).div(vec2(PANE.w, PANE.h)),
  );
  const gloom = (of: 'a' | 'e'): Node<'vec3'> => mix(tone(GLOOM[of][0]), tone(GLOOM[of][1]), shaded.b);
  /** 살림이 사람 앞에 남는다. 성긴 것만 비운다 */
  const over = (base: Node<'vec3'>, body: Node<'vec3'>): Node<'vec3'> => mix(min(base, body), body, shaded.a);
  const make = (id: CoatedId): MeshStandardNodeMaterial => {
    const sheet = sheets[id === 'side-2' || id === 'side-3' ? 'side' : id];
    const material = bakedMaterial({ ...skins[id].maps, a: sheet.texture });
    let glow = material.emissiveNode as Node<'vec3'>;
    if (id.startsWith('side')) {
      const color = material.colorNode as Node<'vec4'>;
      material.colorNode = vec4(mix(color.rgb, over(color.rgb, gloom('a')), shaded.r), color.a);
      // 유리의 반짝임은 몸에 난 구멍으로 보인다
      material.roughnessNode = mix(material.roughnessNode as Node<'float'>, 1, shaded.r);
      glow = mix(glow, over(glow, gloom('e')), shaded.g);
    }
    // 천은 아래의 등불이 비쳐 은은하게 밝다
    if (id === 'awning')
      material.emissiveNode = (material.colorNode as Node<'vec4'>).rgb
        .mul(vec3(0.3, 0.17, 0.08))
        .add((material.colorNode as Node<'vec4'>).rgb.mul(0.7).add(0.1).mul(tinting).mul(0.8));
    else if (!gone && id !== 'nose') material.emissiveNode = glow.mul(lit);
    if (gone) dissolve(material, gone, id === 'awning' ? HASTY : 1);
    // 창의 불빛은 벽보다 먼저 꺼진다. 남으면 안의 가구 위에 떠 보인다
    if (gone && id.startsWith('side')) material.emissiveNode = glow.mul(gone.mul(-2).add(1).max(0));
    // 매단 등이 저마다의 색으로 벽을 물들인다
    if (id.startsWith('side')) {
      const lent = (material.colorNode as Node<'vec4'>).rgb
        .mul(0.7)
        .add(0.16)
        .mul(washing)
        .mul(gone ? 1 : lit);
      material.emissiveNode = (material.emissiveNode as Node<'vec3'>).add(lent);
    }
    return material;
  };
  const materials = Object.fromEntries(COATED.map((id) => [id, make(id)])) as Paintwork<CoatedId>;
  /** 지금 입은 옆면 */
  let worn = 0;
  let drawn = '';
  const shade: Shade = (shadows, wardrobe) => {
    const code = shadows.length ? `${worn}/${codeOf(shadows)}` : '';
    if (code === drawn) return;
    drawn = code;
    const pane = panes[worn];
    if (pane) cast(shadows, wardrobe, pane, dusk);
    dusky.needsUpdate = true;
  };
  /** van은 이 재질을 입은 차 */
  const dress = (van: Object3D): Dress => {
    /** 이 차만 쓰는 도형들. 바꾸면 옛것을 버린다 */
    const own = new Map<Object3D, BufferGeometry>();
    const reshape = (o: Object3D, geometry: BufferGeometry): void => {
      own.get(o)?.dispose();
      own.set(o, geometry);
      if (o instanceof Mesh) o.geometry = geometry;
      o.visible = geometry.getAttribute('position').count > 0;
    };
    return ({ make, paint, exterior, box }) => {
      const { roof, awning, yard: picks, lights } = exterior;
      worn = make;
      const hung: Hung[] = [];
      van.traverse((o) => {
        if (o.userData.make !== undefined) o.visible = o.userData.make === make;
        const part = o.userData.part as Part | undefined;
        if (part === 'load') reshape(o, luggage(roof));
        else if (part === 'yard') reshape(o, yard(picks, box));
        else if (part === 'strand') reshape(o, strand(lights, awning > 0, hung));
        else if (part === 'awning') o.visible = awning > 0;
        else if (part === 'furled') o.visible = awning === 0;
        else if (part === 'shade') reshape(o, shades(picks, box));
      });
      // 앞에 매단 등의 빛은 눈에 그 등이 겹쳐 보이는 벽에 번진다
      wash.draw(
        washed(
          hung.map((one) => ({ ...one, y: one.y - one.z * SEEN_LOWER })),
          W,
          H,
        ),
      );
      const { x: left, y: high } = CAMPER.awning;
      const near = hung.filter(({ z }) => z > 1);
      const seam = high - AWNING.fall;
      tint.draw(
        washed(
          near.map((one) => ({ ...one, x: one.x - left, y: AWNING.valance - (seam - one.y) })),
          cw,
          ch,
        ),
      );
      const side = skins[SIDES[make] ?? 'side'];
      const pixels = painted(side, paint.colors, stock);
      stick(pixels, side, paint.decals, stock);
      sheets.side.draw(pixels);
      for (const id of ['tail', 'nose'] as const) sheets[id].draw(painted(skins[id], paint.colors, stock));
      // 말아 둔 것은 처음 천으로 보인다
      const cloth = cloths[Math.max(0, awning - 1)];
      if (cloth) sheets.awning.draw(painted(cloth, paint.colors, stock));
    };
  };
  return { materials, dress, shade };
}

/** 벽에서 1m 나온 것이 내려다보는 눈에 이만큼 낮게 보인다, 텍셀 */
const SEEN_LOWER = 7.5;
/** 겹쳐 쌓은 짐은 반쯤 지우면 사선 줄로 보인다. 짐과 차양은 벽보다 이만큼 빨리 치운다 */
const HASTY = 2.6;

interface Hull {
  readonly cover: Group;
  readonly base: Group;
  /** 뒤쪽 바퀴. 방 안으로 솟아 있어 앞벽이 사라지면 감춘다 */
  readonly far: readonly Mesh[];
  /** 문 앞 디딤판. 달리는 동안에는 접는다 */
  readonly step: Object3D;
}

/** 밖에서 보이는 차. 집에 들어가면 cover는 사라지고 base는 남는다. gone이 없으면 늘 닫힌 차다 */
function createHull(kit: Kit, coated: Paintwork<CoatedId>, gone?: UniformNode<'float', number>): Hull {
  const paint = { ...kit.paint, ...coated };
  const steel = new MeshStandardNodeMaterial({ color: 0x3a3f50, roughness: 0.6 });
  const rack = steel.clone();
  const glow = new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffd08a });
  if (gone) {
    for (const material of [paint.roof, glow]) dissolve(material, gone);
    for (const material of [paint.load, paint.yard, rack]) dissolve(material, gone, HASTY);
  }
  const dark = new MeshStandardNodeMaterial({ color: 0x0c0f1a, roughness: 1 });

  const cover = new Group();
  const base = new Group();
  // 철물은 모아서 두 덩어리로 그린다
  const rods = { rack: [] as BufferGeometry[], steel: [] as BufferGeometry[], posts: [] as BufferGeometry[] };
  const tagged = (mesh: Mesh, part: Part): Mesh => {
    mesh.userData.part = part;
    return mesh;
  };
  const rod = (to: Object3D, w: number, h: number, d: number, at: Vec): void => {
    rods[to === cover ? 'rack' : 'steel'].push(box(w, h, d).translate(...at));
  };

  SIDES.forEach((name, i) => {
    const mesh = put(cover, plane(W * M, H * M), paint[name], [0, (H * M) / 2, 0]);
    mesh.userData.make = i;
    mesh.visible = i === 0;
  });
  const { roof, tail, nose } = shell();
  put(cover, roof, paint.roof);
  put(cover, tail, paint.tail);
  put(cover, nose, paint.nose);

  // 바퀴 구멍 안쪽과 차 밑
  put(base, box(266 * M, 7 * M, DEPTH - 0.5), dark, [0, 12.5 * M, -DEPTH / 2 - 0.15]);
  for (const x of CAMPER.wheels) put(base, box(40 * M, 27 * M, 0.08), dark, [X(x), 20 * M, -0.42]);
  put(base, box(250 * M, 5 * M, DEPTH - 0.8), dark, [0, 8 * M, -DEPTH / 2 - 0.2]);
  // 타이어는 무게에 눌려 1텍셀 잠긴다
  const { radius } = CAMPER.wheel;
  const tread = new CylinderGeometry(radius * M, radius * M, 0.26, 24);
  tread.rotateX(Math.PI / 2);
  const far: Mesh[] = [];
  for (const x of CAMPER.wheels) {
    put(base, plane(1, 1), paint.wheel, [X(x), (radius - 1) * M, -0.05]);
    put(base, tread, dark, [X(x), (radius - 1) * M, -0.19]);
    far.push(put(base, tread, dark, [X(x), (radius - 1) * M, 0.2 - DEPTH]));
  }

  // 문 앞 디딤판
  const { door } = CAMPER;
  const step = new Group();
  base.add(step);
  rod(step, 26 * M, 0.05, 0.34, [X(door.x + door.w / 2), 9 * M, 0.17]);
  for (const x of [4, door.w - 4]) rod(step, 0.05, 8 * M, 0.05, [X(door.x + x), 5 * M, 0.3]);

  // 하늘빛도 등불도 닿지 않는 자리. 차가 땅을 누르는 무게가 여기서 나온다
  const shade = (w: number, d: number, x: number, z: number, strength: number): Mesh => {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = vec4(0.006, 0.008, 0.02, 1);
    material.opacityNode = float(strength);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, strength) });
    const mesh = new Mesh(new PlaneGeometry(w, d), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.008, z);
    base.add(mesh);
    return mesh;
  };
  shade(272 * M, DEPTH, 0, -DEPTH / 2, 0.82);
  shade(262 * M, 0.2, 0, 0.1, 0.5);
  for (const x of CAMPER.wheels) {
    shade(36 * M, 0.34, X(x), 0.12, 0.45);
    shade(24 * M, 0.2, X(x), 0.05, 0.7);
  }
  step.add(shade(28 * M, 0.42, X(door.x + door.w / 2), 0.2, 0.5));
  for (const x of [CAMPER.awning.x + 2, CAMPER.awning.x + CAMPER.awning.w - 2])
    tagged(shade(8 * M, 0.22, X(x), AWNING.reach - 0.05, 0.55), 'awning');
  tagged(shade(1, 1, 0, 0, 0.4), 'shade').rotation.x = 0;

  // 지붕: 짐칸 난간, 짐, 굴뚝
  const nothing = plane(M, M);
  tagged(put(cover, nothing, paint.load), 'load');
  tagged(put(cover, nothing, paint.yard), 'yard');
  tagged(put(cover, nothing, paint.yard), 'strand').castShadow = false;
  for (const z of [-0.35, -2.3]) {
    rod(cover, 204 * M, 0.05, 0.05, [X(126), ROOF + 0.2, z]);
    for (let x = 26; x <= 226; x += 40) rod(cover, 0.05, 0.2, 0.05, [X(x), ROOF + 0.1, z]);
  }
  rod(cover, 0.16, 0.5, 0.16, [CHIMNEY[0], ROOF + 0.25, CHIMNEY[2]]);
  rod(cover, 0.3, 0.07, 0.3, [CHIMNEY[0], ROOF + 0.55, CHIMNEY[2]]);

  // 차양과 두 기둥
  const cloth = tagged(put(cover, awning(), paint.awning), 'awning');
  cloth.castShadow = false;
  const { x: left, y: high, w: wide } = CAMPER.awning;
  const post = (high - AWNING.fall) * M;
  for (const x of [left + 2, left + wide - 2])
    rods.posts.push(box(0.06, post, 0.06).translate(X(x), post / 2, AWNING.reach - 0.05));

  // 말아서 묶어 둔 어닝
  const roll = new Quads();
  const [from, to, axis, round] = [X(left), X(left + wide), high - 4, 4];
  // 앞쪽 반원만 만든다. 면마다 빛을 다르게 받아 둥글게 보인다
  const FACES = 5;
  const rim = (i: number): Vec => {
    const turn = Math.PI * (i / FACES - 0.5);
    return [0, (axis + Math.sin(turn) * round) * M, 0.06 + (1 + Math.cos(turn)) * 0.5 * round * M * 1.6];
  };
  for (let i = 0; i < FACES; i++) {
    const [[, y, z], [, top, back]] = [rim(i), rim(i + 1)];
    const [v, t] = [(20 + i * 2) * M, (22 + i * 2) * M];
    roll.add(
      [
        [from, y, z],
        [to, y, z],
        [to, top, back],
        [from, top, back],
      ],
      [
        [0, v],
        [wide * M, v],
        [wide * M, t],
        [0, t],
      ],
    );
  }
  tagged(put(cover, roll.build(), paint.awning), 'furled');
  // 양 끝의 마개와 묶은 끈
  const ties = [0, 40, 80, 120].map((x, i) =>
    box((i % 3 ? 2 : 3) * M, 9.4 * M, 0.24).translate(X(left + x), axis * M, 0.15),
  );
  tagged(put(cover, mergeGeometries(ties), rack), 'furled');

  // 문 옆의 등
  const bulb = put(cover, box(0.16, 0.2, 0.12), glow, [X(186), 74 * M, 0.08]);
  bulb.castShadow = false;
  rod(cover, 0.24, 0.05, 0.2, [X(186), 78 * M, 0.1]);
  put(cover, mergeGeometries(rods.rack), rack);
  tagged(put(cover, mergeGeometries(rods.posts), rack), 'awning');
  put(step, mergeGeometries(rods.steel), steel);
  return { cover, base, far, step };
}

const { bed: BED, kitchen: KITCHEN } = CAMPER.windows;
/** 밖을 비추는 등: 문 옆, 지붕 가의 차폭등 둘, 부엌 창과 침대 창으로 새는 빛 */
const OUTER = {
  door: { at: [X(186), 68 * M, 0.8], color: 0xffa850, power: 8.5, reach: 8 },
  rear: { at: [X(78), ROOF + 0.75, 0.55], color: 0xffb878, power: 2.4, reach: 4.5 },
  front: { at: [X(214), ROOF + 0.75, 0.55], color: 0xffb878, power: 2.4, reach: 4.5 },
  kitchen: {
    at: [X(KITCHEN.x + KITCHEN.w / 2), (KITCHEN.y - 4) * M, 1.1],
    color: 0xffa04a,
    power: 6,
    reach: 6,
  },
  bed: { at: [X(BED.x + BED.w / 2), (BED.y - 4) * M, 1.1], color: 0xffa04a, power: 6, reach: 6 },
} as const satisfies Record<string, { at: Vec; color: number; power: number; reach: number }>;

/** 전구를 걸면 지붕 가의 등이 전구의 색으로 조금 더 앞에서 더 밝게 빛난다. 등의 수는 늘지 않는다 */
const STRUNG = { level: 1.9, out: 0.4 } as const;
function string(lamp: Lamp, [x, y, z]: Vec, plain: number, lights: number): void {
  const kind = STRANDS[lights];
  lamp.color.set(kind?.color ?? plain);
  lamp.level = kind ? STRUNG.level : 1;
  lamp.position.set(x, y, z + (kind ? STRUNG.out : 0));
}

/** 스탠드 말고도 켜 두는 가구의 빛의 수. 넘치면 어두운 것부터 끈다 */
const EMBERS = 4;

function outerLamp(name: keyof typeof OUTER, slot?: number): Lamp {
  const { at, color, power, reach } = OUTER[name];
  const lamp = new Lamp(color, power, reach, slot === 0, slot);
  lamp.position.fromArray(at);
  return lamp;
}

/** 남의 차. 문은 열리지 않고, 칠한 재질 말고는 재질과 도형을 모두 함께 쓴다 */
export interface Shell {
  readonly object: Group;
  /** 차체. 등만 남기고 숨길 수 있다 */
  readonly body: Group;
  readonly dress: Dress;
  readonly shade: Shade;
  readonly lamps: readonly Lamp[];
}

/** 닫힌 차 여러 대 */
export async function createShells(count: number): Promise<Shell[]> {
  const kit = await loadKit();
  const own = bodywork(kit);
  const { cover, base } = createHull(kit, own.materials);
  const first = new Group();
  first.add(cover, base);
  const idOf = new Map<unknown, CoatedId>(COATED.map((id) => [own.materials[id], id]));
  return Array.from({ length: count }, (_, i) => {
    const body = i ? first.clone() : first;
    const { materials, dress, shade } = i ? bodywork(kit) : own;
    body.traverse((o) => {
      const id = o instanceof Mesh && idOf.get(o.material);
      if (o instanceof Mesh && id) o.material = materials[id];
    });
    // 여러 대가 함께 보이므로 등을 아낀다: 두 창의 빛과 두 차폭등을 하나씩으로 묶는다
    const window = new Lamp(0xffa04a, 9, 7.5);
    window.position.set(X((KITCHEN.x + BED.x + BED.w) / 2), (KITCHEN.y - 4) * M, 1.3);
    const roof = new Lamp(0xffb878, 3.6, 6);
    const lamps = [outerLamp('door'), window, roof];
    const object = new Group();
    object.add(body, ...lamps);
    const wear = dress(body);
    return {
      ...{ object, body, lamps, shade },
      dress(livery) {
        wear(livery);
        string(roof, [X(140), ROOF + 0.85, 0.7], 0xffb878, livery.exterior.lights);
      },
    };
  });
}

/** 집. 원점은 문이 있는 옆면의 가운데 아래이고, 차는 그 뒤(-z)로 놓인다 */
export async function createCamper(): Promise<Camper> {
  const gone = uniform(0);
  const [kit, paint] = await Promise.all([loadKit(), load(['section', ...INDOOR] as const)]);
  const { materials, dress, shade } = bodywork(kit, gone);
  const { cover, base, far, step } = createHull(kit, materials, gone);
  const spin = uniform(0);
  roll(kit.paint.wheel, (await loadBakedMaps('camper/wheel')).a, spin);
  // 하늘빛은 지붕에 막혀 조금만 든다
  for (const name of INDOOR) paint[name].aoNode = float(0.4);
  const steel = new MeshStandardNodeMaterial({ color: 0x3a3f50, roughness: 0.6 });
  const object = new Group();
  const inner = new Group();
  object.add(cover, inner, base);

  const stand: Shift = { lamp: outerLamp('front', 2), out: OUTER.front.at, in: undefined, level: 0 };
  // 가구의 빛 가운데 가장 밝은 것은 stand가 맡아 사람도 비춘다. 나머지는 방의 재질만 비추므로 장면에 넣지 않는다
  const embers = Array.from({ length: EMBERS }, () => new PointLight(0xffffff, 0, 1));
  let glows: readonly Glow[] = [];
  const kindle = (layout: readonly Seat[]): void => {
    glows = glowsOf(layout);
    const [first] = glows;
    stand.in = first?.at;
    stand.level = first ? first.power / stand.lamp.power : 0;
  };
  const rear: Shift = {
    ...{ lamp: outerLamp('rear', 1), out: OUTER.rear.at },
    ...{ in: [X(46), 84 * M, -1.9], level: 1.8 },
  };
  /** 밖에 건 전구. `Exterior.lights` */
  let bulbs = 0;
  const shifts: readonly Shift[] = [
    // 그림자를 드리우는 등: 문 옆에서 천장으로
    { lamp: outerLamp('door', 0), out: OUTER.door.at, in: [X(150), 90 * M, -0.85], level: 1.4 },
    // 지붕 가의 차폭등은 짐의 앞면을 비추고, 안에서는 침대 위 꼬마전구와 놓아 둔 스탠드가 된다
    rear,
    stand,
    // 부엌 창으로 새던 빛은 운전석의 작은 등이 된다
    { lamp: outerLamp('kitchen', 3), out: OUTER.kitchen.at, in: [X(256), 66 * M, -0.7], level: 0.32 },
  ];
  const leak = outerLamp('bed');
  // 열린 방의 빛이 단면과 앞마당에 떨어진다
  const yard = new Lamp(0xffa04a, 5, 12);
  yard.position.set(X(140), 1.9, 2.2);
  const lamps = [...shifts.map(({ lamp }) => lamp), leak, yard];
  object.add(...lamps);

  // 실내
  put(inner, plane(W * M, H * M), paint.section, [0, (H * M) / 2, -0.02]);
  put(inner, plane(W * M, H * M), paint.wall, [0, (H * M) / 2, -ROOM.back * M]);
  const deck = put(inner, plane(W * M, 96 * M), paint.floor, [0, ROOM.floor * M, -50 * M]);
  deck.rotation.x = -Math.PI / 2;
  const ends = shell(true);
  put(inner, ends.tail, paint['tail-in']);
  put(inner, ends.nose, paint['nose-in']);
  const cut = attribute<'vec3'>(CUT, 'vec3');
  stepAside(paint.furniture, modelWorldMatrix.mul(vec4(cut.x, 0, cut.y, 1)).xyz, cut.z);
  const furniture = put(inner, furnish(FIRST_HOME), paint.furniture, [X(0), 0, 0]);
  // 꾸미는 동안: 든 가구가 스스로 옅게 빛나고, 차지할 칸의 둘레가 보인다
  const tone = uniform(new Color(TONES.aim));
  const [wrong, strength] = [uniform(0), uniform(0)];
  const { colorNode, emissiveNode } = paint.furniture;
  if (colorNode && emissiveNode)
    paint.furniture.emissiveNode = (emissiveNode as Node<'vec3'>).add(
      (tone as unknown as Node<'vec3'>)
        .mul((colorNode as Node<'vec4'>).rgb.mul(0.7).add(0.05))
        .mul(attribute<'float'>(MARK, 'float'))
        // 놓을 수 없으면 색을 못 가려도 알 수 있게 몸과 자리에 빗금을 친다
        .mul(select(wrong.greaterThan(0.5).and(stripes(floor(uv().mul(TEXELS_PER_METER)))), 2.2, strength)),
    );
  const ringed = new MeshBasicNodeMaterial({ depthWrite: false });
  ringed.colorNode = tone;
  const cellAt = floor(uv());
  const edge = min(cellAt, attribute<'vec2'>('span', 'vec2').sub(1).sub(cellAt));
  const hatch = wrong.greaterThan(0.5).and(stripes(cellAt));
  ringed.maskNode = edge.x
    .lessThan(1)
    .or(edge.y.lessThan(attribute<'float'>('thick', 'float')))
    .or(hatch);
  const ring = put(inner, outline([], []), ringed, [X(0), 0, 0]);
  ring.castShadow = ring.receiveShadow = ring.visible = false;
  ring.renderOrder = 1;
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

  const shown = uniform(1);
  const open = (amount: number): void => {
    gone.value = amount;
    shown.value = 1 - amount;
    cover.visible = amount < 1;
    inner.visible = amount > 0;
    for (const wheel of far) wheel.visible = amount === 0;
    // 자리를 옮기는 순간에는 꺼져 있어 튀지 않는다
    const swing = Math.abs(1 - amount * 2);
    for (const { lamp, out, in: within, level } of shifts) {
      const inside = amount >= 0.5;
      lamp.position.fromArray(inside && within ? within : out);
      lamp.level = inside ? (within ? swing * level : 0) : swing;
    }
    const [first, ...rest] = glows;
    if (amount < 0.5) {
      string(rear.lamp, OUTER.rear.at, OUTER.rear.color, bulbs);
      string(stand.lamp, OUTER.front.at, OUTER.front.color, bulbs);
      for (const { lamp } of [rear, stand]) lamp.level *= swing;
    } else {
      rear.lamp.color.set(OUTER.rear.color);
      if (first) stand.lamp.color.set(first.color);
    }
    embers.forEach((ember, i) => {
      const glow = rest[i];
      ember.intensity = glow && amount >= 0.5 ? glow.power * swing : 0;
      if (!glow) return;
      ember.color.set(glow.color);
      ember.distance = glow.reach;
      ember.position.fromArray(glow.at).add(object.position);
      ember.updateMatrixWorld();
    });
    leak.level = 1 - amount;
    yard.level = amount;
  };
  let drawn: readonly Seat[] = FIRST_HOME;
  let marked: readonly Seat[] | undefined;
  let raised = 0;
  kindle(drawn);
  const arrange = (layout: readonly Seat[], hand?: Hand): void => {
    if (hand) {
      tone.value.set(TONES[hand.tone]);
      strength.value = { aim: 0.5, fine: 0.32, wrong: 0.3 }[hand.tone];
      wrong.value = Number(hand.tone === 'wrong');
    }
    const up = hand && hand.tone !== 'aim' ? RAISED : 0;
    if (layout === drawn && hand?.marked === marked && up === raised) return;
    raised = up;
    drawn = layout;
    marked = hand?.marked;
    furniture.geometry.dispose();
    furniture.geometry = furnish(layout, marked, raised);
    ring.geometry.dispose();
    ring.geometry = outline(marked ?? [], layout);
    ring.visible = ring.geometry.getAttribute('position').count > 0;
    kindle(layout);
  };
  open(0);
  const room = new Box3(new Vector3(X(0), 0, -DEPTH), new Vector3(X(W), ROOF, 0));
  const wire = (sources: readonly Light[]): void => {
    const inside = lights([...sources, ...embers]);
    for (const name of INDOOR) paint[name].lightsNode = inside;
    // 등을 등진 면도 바닥과 벽에서 튄 빛을 조금 받는다. 가구만 비추므로 장면에는 넣지 않는다
    const bounce = new DirectionalLight(0xffb070, 0.8);
    bounce.position.set(-0.3, 0.2, 1);
    bounce.updateMatrixWorld();
    paint.furniture.lightsNode = lights([...sources, ...embers, bounce]);
  };
  const wear = dress(object);
  const clothe: Dress = (livery) => {
    wear(livery);
    bulbs = livery.exterior.lights;
  };
  const drive = (metres: number | undefined): void => {
    step.visible = metres === undefined;
    // 0이면 구운 그림 그대로다
    spin.value = metres === undefined ? 0 : -((metres / (CAMPER.wheel.radius * M)) % (Math.PI * 2)) || 1e-4;
  };
  return { object, drive, dress: clothe, shade, open, furnish: arrange, wire, lamps, shown, gone, room };
}
