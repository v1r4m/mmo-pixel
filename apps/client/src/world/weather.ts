import { TEXELS_PER_METER } from '@caravan/shared';
import {
  cameraPosition,
  Fn,
  float,
  floor,
  hash,
  instanceIndex,
  Loop,
  mix,
  mrt,
  positionLocal,
  select,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, UniformNode, Vector3 } from 'three/webgpu';
import {
  AdditiveBlending,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
} from 'three/webgpu';
import { clock } from '../engine/clock.ts';
import type { LampPool } from '../engine/lamps.ts';
import { LAMP_SLOTS } from '../engine/lamps.ts';
import { loadBaked, texels } from '../engine/textures.ts';
import type { Weathering } from './air.ts';

/** 공중의 한 점에 닿는 등불의 빛. 비와 김처럼 노멀이 없는 것에 쓴다 */
function lampsAt(at: Node<'vec3'>, lamps: LampPool): Node<'vec3'> {
  const spots = uniformArray<'vec4'>(lamps.spots, 'vec4');
  const glows = uniformArray<'vec3'>(lamps.glows, 'vec3');
  return Fn(() => {
    const sum = vec3(0).toVar();
    Loop(LAMP_SLOTS, ({ i }) => {
      const spot = spots.element(i);
      const d = spot.xyz.sub(at).length().toVar();
      const edge = float(1).sub(d.div(spot.w)).max(0);
      sum.addAssign(glows.element(i).mul(edge.mul(edge)).div(d.mul(d).add(0.8)));
    });
    return sum;
  })() as Node<'vec3'>;
}

const skyAt = (now: Weathering) =>
  uniform(
    now.sky
      .clone()
      .multiplyScalar(now.fill)
      .add(now.key.clone().multiplyScalar(now.power * 0.3)),
  );

/** 같은 판을 count장 그린다. 자리는 셰이더가 번호로 정한다 */
function many(w: number, h: number, count: number, material: MeshBasicNodeMaterial): Mesh {
  const card = new PlaneGeometry(w / TEXELS_PER_METER, h / TEXELS_PER_METER);
  const geometry = new InstancedBufferGeometry();
  geometry.index = card.index;
  for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, card.getAttribute(name));
  geometry.instanceCount = count;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

const onTexel = (v: Node<'float'>): Node<'float'> =>
  floor(v.mul(TEXELS_PER_METER)).add(0.5).div(TEXELS_PER_METER);
/** 판 안의 텍셀 번호. 왼쪽 아래가 0 */
const cellOf = (w: number, h: number): Node<'vec2'> => floor(uv().mul(vec2(w, h)));

/** 비가 닿는 바닥. 물방울이 튄다 */
export interface Floor {
  readonly left: number;
  readonly right: number;
  readonly back: number;
  readonly front: number;
  readonly y: number;
}

/** 비가 들지 않는 상자. 지붕이 있는 실내. 두 모서리는 장면이 도는 동안 옮겨도 된다 */
export interface Shelter {
  readonly low: Vector3;
  readonly high: Vector3;
  /** 앞벽이 걷힌 정도, 0..1. 걷히면 눈과 방 사이의 비도 그리지 않는다: 방에 내리는 비로 보인다 */
  readonly opened: UniformNode<'float', number>;
}

const DROPS = 2600;
const [DROP_W, DROP_H] = [2, 18];
/** 비가 내리는 상자, m. 좌우로는 카메라를 따라 되풀이된다 */
const RAIN = { w: 34, back: -21, front: 9, top: 13, bottom: -5, speed: 15 };
/** 1m 떨어질 때 옆으로 밀리는 거리. 9칸에 1칸 꺾인 도트 줄과 맞춘다 */
const SLANT = 0.11;

/** 빗줄기. 등불 가까이에서 그 색으로 빛난다 */
export function createRain(now: Weathering, lamps: LampPool, shelters: readonly Shelter[] = []): Mesh {
  const id = float(instanceIndex);
  const pick = (n: number): Node<'float'> => hash(id.mul(7).add(n));
  const height = RAIN.top - RAIN.bottom;
  const place = Fn(() => {
    const speed = pick(3).mul(0.25).add(0.875).mul(RAIN.speed);
    const fall = pick(1).mul(height).add(clock.mul(speed)).toVar();
    const round = floor(fall.div(height));
    const y = float(RAIN.top).sub(fall.mod(height)).toVar();
    // 한 번 떨어질 때마다 자리를 바꾼다
    const seat = hash(id.mul(7).add(round.mul(8191)).add(5)).mul(RAIN.w);
    const x = seat
      .add(y.mul(SLANT))
      .sub(cameraPosition.x)
      .mod(RAIN.w)
      .sub(RAIN.w / 2)
      .add(cameraPosition.x);
    const z = pick(2)
      .mul(RAIN.front - RAIN.back)
      .add(RAIN.back);
    return vec3(onTexel(x), onTexel(y), z);
  })() as Node<'vec3'>;
  const at = varying(place);
  const material = new MeshBasicNodeMaterial({
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  material.positionNode = positionLocal.add(place);
  const cell = cellOf(DROP_W, DROP_H);
  // 비스듬한 줄: 가운데에서 한 번만 옆으로 꺾인다. 꼬리로 갈수록 옅다
  const on = cell.x.equal(floor(cell.y.div(9)));
  const long = varying(floor(pick(4).mul(9).add(9)));
  const lot = varying(pick(6));
  const rooms = shelters.map(({ low, high, opened }) => ({ low: uniform(low), high: uniform(high), opened }));
  type Corners = Pick<(typeof rooms)[number], 'low' | 'high'>;
  /** 빗방울을 지나는 눈길이 z의 벽에서 이 네모에 닿는가 */
  const covers = ({ low, high }: Corners, z: Node<'float'>): Node<'bool'> => {
    const reach = cameraPosition.z.sub(z).div(cameraPosition.z.sub(at.z).max(0.1));
    const hit = varying(cameraPosition.add(at.sub(cameraPosition).mul(reach)));
    return hit.x
      .greaterThan(low.x)
      .and(hit.x.lessThan(high.x))
      .and(hit.y.greaterThan(low.y))
      .and(hit.y.lessThan(high.y.add(DROP_H / TEXELS_PER_METER)));
  };
  const seen = rooms.map((room) =>
    at.z
      .greaterThan(room.low.z)
      .and(lot.lessThan(room.opened))
      .and(covers(room, room.high.z).or(covers(room, room.low.z))),
  );
  const dry = rooms.map(({ low, high }) =>
    at.x
      .greaterThan(low.x)
      .and(at.x.lessThan(high.x))
      .and(at.y.lessThan(high.y))
      .and(at.z.greaterThan(low.z))
      .and(at.z.lessThan(high.z)),
  );
  material.maskNode = [...dry, ...seen].reduce(
    (mask, inside) => mask.and(inside.not()),
    on.and(cell.y.lessThan(long)),
  );
  const tail = select(cell.y.greaterThan(long.mul(0.55)), float(0.5), float(1));
  const light = varying(lampsAt(place, lamps).mul(0.24).add(skyAt(now).mul(0.2)).min(0.8));
  // 난간 너머는 안개가 짙다
  const far = at.z.add(21).div(19).clamp(0.25, 1);
  material.colorNode = vec4(light.mul(tail).mul(far), 1);
  return many(DROP_W, DROP_H, DROPS, material);
}

const [SPLASH_W, SPLASH_H] = [7, 5];
/** 바닥에서 튀는 물방울. 점 → 왕관 → 흩어진 점, 15fps */
export function createSplashes(now: Weathering, lamps: LampPool, floors: readonly Floor[]): Mesh[] {
  return floors.map((ground, n) => {
    const [w, d] = [Math.min(24, ground.right - ground.left), ground.front - ground.back];
    const count = Math.min(260, Math.round(w * d * 1.1));
    const id = float(instanceIndex).add(n * 1000);
    const beat = clock
      .mul(2.4)
      .add(hash(id.mul(3).add(1)))
      .toVar();
    const turn = id.mul(3).add(floor(beat).mul(6151)).toVar();
    const middle = cameraPosition.x.clamp(ground.left + w / 2, ground.right - w / 2);
    const place = vec3(
      onTexel(hash(turn.add(11)).sub(0.5).mul(w).add(middle)),
      ground.y + SPLASH_H / 2 / TEXELS_PER_METER,
      hash(turn.add(12)).mul(d).add(ground.back),
    );
    const frame = varying(floor(beat.fract().mul(6.25)));
    const material = new MeshBasicNodeMaterial({
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    material.positionNode = positionLocal.add(place);
    const cell = cellOf(SPLASH_W, SPLASH_H);
    const off = cell.x.sub(3).abs();
    const dot = off.equal(0).and(cell.y.lessThan(2));
    const crown = off
      .equal(1)
      .and(cell.y.equal(1))
      .or(off.equal(2).and(cell.y.equal(2)));
    const spray = off
      .equal(3)
      .and(cell.y.equal(2))
      .or(off.equal(1).and(cell.y.equal(3)));
    material.maskNode = select(
      frame.lessThan(0.5),
      dot,
      select(frame.lessThan(1.5), crown, spray.and(frame.lessThan(2.5))),
    );
    const light = varying(lampsAt(place, lamps).mul(0.22).add(skyAt(now).mul(0.16)).min(0.7));
    material.colorNode = vec4(light, 1);
    return many(SPLASH_W, SPLASH_H, count, material);
  });
}

const STEAM = { w: 96, h: 112, columns: 8, rows: 6, fps: 12, foot: 44 };

export interface Vent {
  /** 장면이 도는 동안 옮겨도 된다 */
  readonly at: Vector3;
  /** 짙기, 0..1 */
  readonly thick: number;
  /** 되풀이를 어긋나게 한다, 초 */
  readonly late: number;
  /** 굴뚝처럼 사라질 수 있는 곳의 보이는 정도, 0..1 */
  readonly shown?: UniformNode<'float', number>;
}

/** 배기구와 맨홀의 김. 농담 세 단계의 반투명 덩어리이고, 옆의 등불에 물든다 */
export async function createSteam(now: Weathering, lamps: LampPool, vents: readonly Vent[]): Promise<Mesh[]> {
  const sheet = await loadBaked('fx/steam', 'a');
  sheet.generateMipmaps = false;
  return vents.map(({ at, thick, late, shown }) => {
    const { w, h, columns, rows, fps, foot: root } = STEAM;
    const frame = floor(clock.add(late).mul(fps)).mod(columns * rows);
    const corner = vec2(frame.mod(columns), float(rows - 1).sub(floor(frame.div(columns))));
    // 칸 가장자리의 반 텍셀을 잘라 옆 칸이 새어 들지 않게 한다
    const inner = uv().clamp(vec2(0.5 / w, 0.5 / h), vec2(1 - 0.5 / w, 1 - 0.5 / h));
    const ink = texels(sheet, corner.add(inner).div(vec2(columns, rows))) as unknown as Node<'vec4'>;
    const rise = floor(uv().y.mul(h)).div(h);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const base = uniform(at);
    // 아래와 위의 빛을 재서 높이로 섞는다. 등불에서 올라올수록 색이 식는다
    const foot = varying(lampsAt(base.add(vec3(0, 0.5, 0.1)), lamps));
    const head = varying(lampsAt(base.add(vec3(0, 2.6, 0.1)), lamps));
    const light = mix(foot, head, rise).mul(0.85).add(skyAt(now).mul(0.42));
    const tone = ink.r.mul(0.75).add(0.35);
    // 위로 갈수록 여섯 단계로 옅어져 사라진다
    const thin = floor(rise.mul(rise).mul(6)).div(6).mul(0.95).oneMinus();
    const alpha = ink.a
      .mul(ink.r.mul(0.35).add(0.75))
      .mul(thin)
      .mul(thick)
      .mul(shown ?? 1);
    material.colorNode = vec4(light.mul(tone).min(0.9), 1);
    material.opacityNode = alpha;
    // 뒤의 간판이 김에 가린 만큼 덜 번진다
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
    const mesh = new Mesh(new PlaneGeometry(w / TEXELS_PER_METER, h / TEXELS_PER_METER), material);
    material.positionNode = positionLocal
      .add(vec3((w / 2 - root) / TEXELS_PER_METER, h / 2 / TEXELS_PER_METER, 0))
      .add(base);
    mesh.frustumCulled = false;
    return mesh;
  });
}
