import { TEXELS_PER_METER } from '@caravan/shared';
import {
  atan,
  cameraPosition,
  clamp,
  cos,
  Fn,
  float,
  floor,
  fwidth,
  instancedDynamicBufferAttribute,
  int,
  ivec2,
  Loop,
  max,
  mix,
  mrt,
  positionLocal,
  select,
  sin,
  textureLoad,
  transformNormalToView,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import {
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  type MeshStandardNodeMaterial,
  PlaneGeometry,
} from 'three/webgpu';
import { LAMP_SLOTS, LIT } from '../engine/lamps.ts';
import type { LookBank, Worn } from './bank.ts';
import type { Clip } from './sheet.ts';
import { CELL, columnOf, facing, GLOW_SHIFT, RIM_BIT } from './sheet.ts';

export interface Person {
  readonly worn: Worn;
  /** 발이 닿는 곳, m */
  x: number;
  y: number;
  z: number;
  /** 라디안: 0 오른쪽, π/2 보는 사람 쪽 */
  heading: number;
  clip: Clip;
  /** 0..1에서 되풀이 */
  phase: number;
}

/** 어두운 곳에서도 옷 색이 남는 만큼 스스로 내는 빛 */
const SELF_LIGHT = 0.35;
/** 발광 한 단계의 밝기 */
const GLOW = 0.22;

/** 둘레의 불빛이 몸과 윤곽을 물들이는 세기 */
const TINT = { body: 0.05, rim: 0.22 };
/** 물들이는 빛은 등이 닿는 거리보다 이만큼 멀리 간다 */
const CARRY = 1.6;

/**
 * 둘레의 불빛이 몸을 물들이는 색. 점광원은 거리의 제곱으로 약해져, 벽은 물들어도 몇 미터 떨어진
 * 사람은 회색으로 남는다. 천천히 약해지는 빛을 온 쪽으로만 더해 인물을 바탕에서 떼어 낸다
 */
const tint = (chest: Node<'vec3'>, nx: Node<'float'>, ny: Node<'float'>, rim: Node<'bool'>): Node<'vec3'> => {
  const spots = uniformArray<'vec4'>(LIT.spots, 'vec4');
  const glows = uniformArray<'vec3'>(LIT.glows, 'vec3');
  const [low, high] = [uniform(LIT.room.low), uniform(LIT.room.high)];
  const indoors = (at: Node<'vec3'>): Node<'bool'> => at.greaterThan(low).all().and(at.lessThan(high).all());
  return Fn(() => {
    const sum = vec3(0).toVar();
    const home = indoors(chest).toVar();
    Loop(LAMP_SLOTS, ({ i }) => {
      const spot = spots.element(i);
      const to = spot.xyz.sub(chest).toVar();
      const d = to.length().toVar();
      const edge = clamp(float(1).sub(d.div(spot.w.mul(CARRY))), 0, 1);
      const way = to.div(max(d, 0.01));
      // 옆과 위에서 온 만큼만. 윤곽은 빛 쪽 가장자리에만 걸린다
      const facing = clamp(way.x.mul(nx).add(way.y.mul(ny).mul(0.5)), 0, 1);
      const body = facing.mul(0.7).add(0.3).mul(TINT.body);
      sum.addAssign(
        glows
          .element(i)
          .mul(edge.mul(edge))
          .mul(select(home.and(indoors(spot.xyz).not()), float(0), float(1)))
          .mul(select(rim, facing.mul(TINT.rim), body))
          .div(d.mul(0.35).add(1)),
      );
    });
    return sum;
  })() as Node<'vec3'>;
};

function peopleMaterial(bank: LookBank, place: Node<'vec4'>, cell: Node<'vec4'>): MeshStandardNodeMaterial {
  const at = varying(cell);
  const flip = varying(place.w);
  const p = uv().flipY().mul(vec2(CELL.w, CELL.h));
  // 발의 가운데는 칸 가운데 텍셀(32)의 중심이다. 그 축으로 뒤집는다
  const q = vec2(select(flip.lessThan(0), float(CELL.w + 1).sub(p.x), p.x), p.y);
  const load = (texel: Node<'vec2'>): Node<'vec4'> => {
    const inside = clamp(texel, vec2(0), vec2(CELL.w - 1, CELL.h - 1));
    const texelAt = ivec2(at.xy.mul(vec2(CELL.w, CELL.h)).add(inside).add(0.5));
    return textureLoad(bank.sheets, texelAt, int(0)).depth(int(at.z.add(0.5)));
  };
  /** 색 번호는 섞을 수 없으므로 색을 찾은 뒤에 섞는다. 알파를 곱한 색 */
  const paint = (texel: Node<'vec2'>): Node<'vec4'> => {
    const index = int(load(texel).r.mul(255).add(0.5));
    const color = textureLoad(bank.palettes, ivec2(index, int(at.w.add(0.5))), int(0));
    const there = float(index.greaterThan(int(0)));
    return vec4(color.rgb.mul(there), there);
  };
  // texels()와 같다: 텍셀 경계가 화면 픽셀에 걸친 만큼만 섞는다
  const seam = floor(q.add(0.5));
  const f = clamp(q.sub(seam).div(max(fwidth(q), 1e-5)), -0.5, 0.5).add(0.5);
  const row = (y: number) => mix(paint(seam.add(vec2(-1, y))), paint(seam.add(vec2(0, y))), f.x);
  const mixed = mix(row(-1), row(0), f.y).toVar();
  const color = mixed.rgb.div(max(mixed.a, 1e-4));

  const bits = int(load(floor(q)).g.mul(255).add(0.5)).toVar();
  const surface = textureLoad(
    bank.palettes,
    ivec2(int(load(floor(q)).r.mul(255).add(0.5)), int(at.w.add(0.5))),
    int(0),
  );
  const way = bits.bitAnd(int(15));
  const rim = bits.bitAnd(int(RIM_BIT)).greaterThan(int(0));
  const nx = float(way.mod(int(3)))
    .sub(1)
    .mul(flip);
  const ny = float(1).sub(float(way.div(int(3))));
  // 윤곽의 바깥 1텍셀은 조금 뒤를 본다: 뒤쪽 빛은 여기에만 닿는다
  const normal = vec3(nx, ny, select(rim, float(-0.8), float(1.1))).normalize();
  const glow = color.mul(float(bits.shiftRight(int(GLOW_SHIFT)))).mul(GLOW);

  const material = new MeshPhysicalNodeMaterial({ metalness: 0 });
  // 판은 뒷면이 없다. 어느 쪽 빛에도 그림자를 드리운다
  material.shadowSide = DoubleSide;
  // 옆에서 오는 빛에도 그림자가 실처럼 가늘어지지 않게, 그림자를 만들 때만 빛 쪽으로 반쯤 돌아선다.
  // 끝까지 돌리면 그림자가 발에서 떨어진다
  const toLight = cameraPosition.xz.sub(place.xz);
  const side = select(toLight.y.lessThan(0), float(-1), float(1));
  const turn = atan(toLight.x.mul(side), toLight.y.abs().add(0.001)).mul(0.5);
  material.castShadowPositionNode = vec3(
    positionLocal.x.mul(cos(turn)),
    positionLocal.y,
    positionLocal.x.mul(sin(turn)).negate(),
  ).add(place.xyz);
  // 몸 전체가 발밑 한 점의 그림자를 받는다. 텍셀마다 재면 자기 판의 그림자가 줄무늬로 앉는다
  material.receivedShadowPositionNode = varying(place.xyz.add(vec3(0, 0.03, 0)));
  material.positionNode = positionLocal.add(place.xyz);
  // 윤곽의 바깥 텍셀은 어두운 옷에서도 뒤쪽 빛의 색을 띤다
  material.colorNode = select(rim, mix(color, vec3(1), 0.5), color);
  material.roughnessNode = surface.a;
  // 젖은 비닐은 마른 천보다 세게 비친다
  material.iorNode = select(surface.a.lessThan(0.3), float(2.4), float(1.5));
  material.maskNode = mixed.a.greaterThan(0.5);
  material.normalNode = transformNormalToView(normal);
  const around = tint(varying(place.xyz.add(vec3(0, 1.1, 0))), nx, ny, rim);
  const cloth = select(rim, mix(color, vec3(1), 0.5), color);
  material.emissiveNode = color.mul(SELF_LIGHT).add(glow).add(cloth.mul(around));
  // 블룸이 읽는 버퍼에는 빛나는 줄만 남긴다
  material.mrtNode = mrt({ emissive: glow });
  return material;
}

/** 발이 바닥에 닿은 자리의 어둠. 빛의 방향과 무관하게 늘 있다 */
function contactShadow(place: Node<'vec4'>): Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial> {
  const [w, d] = [0.9, 0.34];
  const card = new PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const geometry = new InstancedBufferGeometry();
  geometry.index = card.index;
  for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, card.getAttribute(name));
  const size = vec2(w, d).mul(TEXELS_PER_METER);
  const p = floor(uv().mul(size)).add(0.5).div(size).sub(0.5).mul(2);
  const r = p.dot(p);
  const material = new MeshBasicNodeMaterial({ color: 0x080a18, transparent: true, depthWrite: false });
  material.opacityNode = select(r.lessThan(0.4), float(0.6), select(r.lessThan(1), float(0.3), float(0)));
  // 바닥과 겹쳐 깜빡이지 않게 조금 띄운다
  material.positionNode = positionLocal.add(place.xyz).add(vec3(0, 0.012, 0));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** 여러 사람을 한 번에 그린다. 늘 카메라와 나란히 서므로 회전이 없다 */
export class People {
  readonly object = new Group();
  readonly #meshes: readonly Mesh<InstancedBufferGeometry>[];
  readonly #place: InstancedBufferAttribute;
  readonly #cell: InstancedBufferAttribute;

  constructor(bank: LookBank, capacity: number) {
    const w = CELL.w / TEXELS_PER_METER;
    const h = CELL.h / TEXELS_PER_METER;
    const card = new PlaneGeometry(w, h);
    card.translate(-0.5 / TEXELS_PER_METER, h / 2 - CELL.foot / TEXELS_PER_METER, 0);
    const geometry = new InstancedBufferGeometry();
    geometry.index = card.index;
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, card.getAttribute(name));

    this.#place = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.#cell = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const place = instancedDynamicBufferAttribute<'vec4'>(this.#place, 'vec4');
    const material = peopleMaterial(bank, place, instancedDynamicBufferAttribute<'vec4'>(this.#cell, 'vec4'));
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.#meshes = [mesh, contactShadow(place)];
    this.object.add(...this.#meshes);
  }

  update(people: readonly Person[]): void {
    if (people.length > this.#place.count) throw new Error(`사람이 너무 많다: ${people.length}`);
    people.forEach(({ worn, x, y, z, heading, clip, phase }, i) => {
      const { view, mirror } = facing(heading);
      this.#place.setXYZW(i, x, y, z, mirror ? -1 : 1);
      this.#cell.setXYZW(i, columnOf(clip, phase), view, worn.layer, worn.row);
    });
    this.#place.needsUpdate = this.#cell.needsUpdate = true;
    for (const mesh of this.#meshes) mesh.geometry.instanceCount = people.length;
  }
}
