import {
  cameraPosition,
  Fn,
  float,
  floor,
  hash,
  mix,
  mrt,
  mx_noise_float,
  positionWorld,
  select,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { Color, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { clock } from '../engine/clock.ts';
import { BACKDROP_Z } from '../engine/fog.ts';
import { loadBaked, texels } from '../engine/textures.ts';
import type { Weathering } from './air.ts';

/** 원경판의 밀도, 텍셀/m. 초점에서 23m 뒤에 두면 화면에서 가까운 물건과 텍셀 크기가 같다 */
const DENSITY = 16;
const [WIDTH, HEIGHT] = [1024, 256];
/** 판의 아래 끝, m. 난간 너머 내려다보이는 도시라서 땅보다 낮다 */
const FOOT = -6;
/** 길의 양 끝에 서도 판의 끝이 보이지 않는 폭, m */
const SPAN = 260;

/**
 * 가까운 겹부터. 판은 모두 거의 같은 자리에 있고 시차만 다르게 흐른다.
 * 정말로 먼 곳에 두면 텍셀이 화면 픽셀보다 작아져 뭉개진다.
 */
export const CITY = [
  { parallax: 0.42, haze: 0 },
  { parallax: 0.32, haze: 0.24 },
  { parallax: 0.23, haze: 0.48 },
  { parallax: 0.15, haze: 0.66 },
  { parallax: 0.08, haze: 0.82 },
] as const;
/** 시장보다 오른쪽. 여기부터는 길 위다 */
const ELSEWHERE = 200;
/** 판이 놓인 거리의 물건이 카메라를 따라 흐르는 비율 */
const OWN = 0.495;

/** 겹이 카메라를 따라가는 거리, m. 텍셀 단위로 끊어 옮긴다 */
export const drift = (cameraX: number, parallax: number): number =>
  Math.floor(cameraX * (1 - parallax / OWN) * DENSITY + 0.5) / DENSITY;

/** 단계로 끊은 농담. 경계는 망점 대신 느린 얼룩으로 흔들어 안개 덩이처럼 보이게 한다 */
const stepped = (value: Node<'float'>, steps: number, cell: Node<'vec2'>, salt = 0): Node<'float'> => {
  const p = vec3(cell.x.mul(0.009), cell.y.mul(0.045), salt);
  const ragged = mx_noise_float(p)
    .mul(1.1)
    .add(mx_noise_float(p.mul(2.3)).mul(0.25));
  return floor(value.mul(steps).add(ragged).add(0.5)).div(steps).clamp(0, 1);
};

/** 하늘과 원경 도시 5겹. 스스로 안개에 잠긴 색을 내므로 조명과 그림자를 받지 않는다 */
export async function createSkyline(now: Weathering): Promise<Group> {
  const group = new Group();
  const pages = await Promise.all(
    CITY.map((_, i) =>
      Promise.all([loadBaked(`far/city-${i + 1}`, 'a'), loadBaked(`far/city-${i + 1}`, 'e')]),
    ),
  );
  /** 해가 있으면 창의 불이 보이지 않는다 */
  const dark = Math.min(1, Math.max(0.12, 1.7 - now.fill));
  // 도시의 불빛이 낮은 하늘과 골짜기의 안개를 물들인다
  const low = now.fog
    .clone()
    .multiplyScalar(1.55 + 0.35 * dark)
    .lerp(new Color(0xff5aa0), 0.045 * dark);
  const high = now.fog.clone().multiplyScalar(0.42).lerp(now.sky, 0.04);
  const [near, top] = [uniform(low), uniform(high)];
  const light = uniform(
    now.sky
      .clone()
      .multiplyScalar(now.fill * (0.4 - 0.1 * dark))
      .add(now.key.clone().multiplyScalar(now.power * 0.12)),
  );

  const board = (h: number, y: number, z: number, material: MeshBasicNodeMaterial): void => {
    const mesh = new Mesh(new PlaneGeometry(SPAN, h), material);
    mesh.position.set(0, y + h / 2, z);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    group.add(mesh);
  };

  const sky = new MeshBasicNodeMaterial();
  sky.colorNode = Fn(() => {
    const shift = floor(cameraPosition.x.mul(0.95 * DENSITY).add(0.5)).div(DENSITY);
    const cell = floor(vec2(positionWorld.x.sub(shift), positionWorld.y).mul(DENSITY)).toVar();
    const at = cell.div(DENSITY);
    const height = at.y.sub(2).div(8).clamp(0, 1);
    const color = mix(near, top, stepped(height, 9, cell)).toVar();
    // 낮게 깔린 구름: 아래가 도시 빛에 물든다
    const p = vec3(at.x.sub(clock.mul(0.12)).mul(0.13), at.y.mul(0.55), 3);
    const cloud = mx_noise_float(p)
      .add(mx_noise_float(p.mul(2.7)).mul(0.22))
      .toVar();
    color.assign(mix(color, near, stepped(smoothstep(0.02, 0.5, cloud), 3, cell).mul(0.42)));
    const seed = cell.x.add(4096).add(cell.y.add(512).mul(8192));
    const star = hash(seed)
      .greaterThan(now.cover > 0.3 || dark < 0.95 ? 2 : 0.9984)
      .and(cloud.lessThan(0))
      .and(at.y.greaterThan(8));
    return vec4(color.add(select(star, vec3(0.35 * dark * dark), vec3(0))), 1);
  })();
  board(30, FOOT, BACKDROP_Z - 0.6, sky);

  pages.forEach(([a, e], i) => {
    const layer = CITY[i];
    if (!layer) return;
    board(HEIGHT / DENSITY, FOOT, BACKDROP_Z - 0.1 * (i + 1), cityMaterial(a, e, layer));
  });

  function cityMaterial(a: Texture, e: Texture, { parallax, haze }: (typeof CITY)[number]) {
    const follow = floor(cameraPosition.x.mul((1 - parallax / OWN) * DENSITY).add(0.5)).div(DENSITY);
    const p = vec2(positionWorld.x.sub(follow), positionWorld.y.sub(FOOT)).mul(DENSITY);
    const at = p.div(vec2(WIDTH, HEIGHT));
    const wall = texels(a, at) as unknown as Node<'vec4'>;
    const cell = floor(p);
    // 길을 달리면 같은 판이 여러 번 돌아온다. 돌 때마다 다른 창에 불이 켜져 같은 도시로 보이지 않는다
    const lap = floor(at.x);
    const room = hash(
      floor(cell.x.div(24))
        .add(9000)
        .add(lap.mul(131))
        .add(haze * 5000),
    );
    const awake = select(cameraPosition.x.greaterThan(ELSEWHERE), step(0.55, room).mul(1.5), float(1));
    const lit = (texels(e, at) as unknown as Node<'vec4'>).rgb.mul(awake);
    // 골짜기에 고인 안개. 발치일수록 짙다
    const pooled = smoothstep(150, 20, cell.y.add(haze * 70 + 14)).mul(0.08 + haze * 0.4);
    const veil = float(haze)
      .add(stepped(pooled, 9, cell, haze * 40 + 1).mul(1 - haze))
      .min(0.94);
    const glow = lit.mul(veil.mul(0.75).oneMinus()).mul(dark);
    const material = new MeshBasicNodeMaterial();
    material.maskNode = wall.a.greaterThan(0.5);
    material.colorNode = vec4(mix(wall.rgb.mul(light), near, veil).add(glow.mul(0.9)), 1);
    // 번지는 것은 켜진 창과 간판뿐이다
    material.mrtNode = mrt({ emissive: vec4(glow.mul(0.6), 1) });
    return material;
  }
  return group;
}
