import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PointLight,
  Scene,
  SpotLight,
} from 'three/webgpu';
import { box, plane } from '../engine/geometry.ts';
import type { Params } from '../engine/params.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';
import type { Stage } from './stage.ts';

const IDS = [
  'asphalt',
  'paver',
  'concrete',
  'shutter',
  'rust-plate',
  'wall-tile',
  'glass',
  'tarp',
  'brick',
  'wood',
  'corrugated',
  'tread-plate',
  'lane',
] as const;
type Id = (typeof IDS)[number];

/** 재질 견본: 기본 재질 12종을 2층짜리 상가 정면 하나에 모아 밤비 직후의 빛으로 본다. */
export async function createMaterials({ hour }: Params): Promise<Stage> {
  const loaded = await Promise.all(
    IDS.map(async (id) => [id, bakedMaterial(await loadBakedMaps(`street/${id}`))] as const),
  );
  const materials = Object.fromEntries(loaded) as Record<Id, MeshStandardNodeMaterial>;
  const scene = new Scene();
  scene.background = new Color(0x141a33);

  const put = (id: Id, w: number, h: number, d: number, x: number, y: number, z: number): Mesh => {
    const mesh = new Mesh(box(w, h, d, x), materials[id]);
    mesh.position.set(x, y + h / 2, z - d / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const floor = (id: Id, w: number, d: number, x: number, z: number): Mesh => {
    const mesh = new Mesh(plane(w, d), materials[id]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  // 바닥: 차도, 인도, 상가 앞 철판
  floor('asphalt', 40, 14, 0, 9);
  floor('lane', 40, 0.25, 0, 4.25).position.y = 0.004;
  put('paver', 40, 0.16, 3, 0, 0, 2);
  put('concrete', 4, 0.2, 1.4, -2.2, 0, 0.6);
  put('tread-plate', 4, 0.06, 1.44, -2.2, 0.2, 0.62);

  // 1층: 벽돌, 셔터, 유리, 타일. 사이는 콘크리트 기둥
  put('brick', 4.4, 3, 1, -7.4, 0, -1.2);
  put('shutter', 4.5, 2.6, 0.6, -2.55, 0, -1.4);
  put('concrete', 4.8, 0.5, 1, -2.6, 2.6, -1.2);
  put('glass', 4, 3, 0.4, 2.2, 0, -1.4);
  put('wall-tile', 4.6, 3, 1, 7, 0, -1.2);
  for (const x of [-9.8, -5, -0.1, 4.45, 9.5]) put('concrete', 0.5, 3.1, 1.3, x, 0, -1);
  put('concrete', 20, 0.35, 1.7, 0, 3.05, -0.9);

  // 2층: 콘크리트, 녹슨 철판, 나무, 골함석
  put('concrete', 5, 3, 1, -7.3, 3.4, -1.6);
  put('rust-plate', 5, 3.4, 1, -2.4, 3.4, -1.4);
  put('wood', 4.6, 3, 1, 2.6, 3.4, -1.7);
  put('corrugated', 4.8, 3.6, 1, 7.4, 3.4, -1.5);

  // 유리 위에 늘어진 천막
  const awning = new Mesh(box(4.0, 1.9, 0.06), materials.tarp);
  awning.position.set(2.2, 2.55, -0.55);
  awning.rotation.x = -1.05;
  awning.castShadow = awning.receiveShadow = true;
  scene.add(awning);

  const day = Math.max(0, Math.cos(((hour - 12) / 12) * Math.PI));
  scene.add(new HemisphereLight(0x7078b8, 0x2c2038, 1.4 + day * 1.2));
  const key = new DirectionalLight(new Color(0x9aa4ec).lerp(new Color(0xfff0d8), day), 1.1 + day * 2.2);
  key.position.set(-7, 11, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 12, bottom: -8, near: 1, far: 34 });
  scene.add(key);

  // 빛마다 눈에 보이는 원인을 둔다
  const fixture = new MeshStandardNodeMaterial({ color: 0x262a36, roughness: 0.6 });
  const lamp = (
    color: number,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    power: number,
    reach: number,
  ): void => {
    const tube = new Mesh(
      box(w, h, 0.08),
      new MeshStandardNodeMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 1 }),
    );
    tube.position.set(x, y, z);
    // 등을 붙드는 어두운 기구
    const housing = new Mesh(box(w + 0.14, h + 0.14, 0.1), fixture);
    housing.position.set(x, y, z - 0.07);
    scene.add(housing);
    const light = new PointLight(color, power, reach);
    light.position.set(x, y, z + 0.9);
    scene.add(tube, light);
  };
  lamp(0xff2d86, 0.16, 1.7, 9.5, 1.9, -0.85, 9, 9);
  lamp(0x2fe0ff, 1.8, 0.14, -7.3, 2.3, -1.1, 12, 7);
  // 처마 밑 등은 아래로만 비춘다. 점광은 처마를 뚫고 위층을 비춘다
  lamp(0xffb35c, 0.5, 0.14, -2.6, 2.95, -0.75, 0, 1);
  const down = new SpotLight(0xffb35c, 60, 9, 1.25, 0.7);
  down.position.set(-2.6, 2.95, -0.2);
  down.target.position.set(-2.6, 0, -0.5);
  scene.add(down, down.target);
  lamp(0xffb35c, 0.14, 0.5, -0.35, 5.3, -1.2, 10, 9);
  // 불 켜진 창에서 새는 빛
  const spill = new PointLight(0xffa050, 8, 7);
  spill.position.set(2.8, 1.2, -0.3);
  scene.add(spill);
  return { scene, focus: { x: 0, y: 2.6, z: 0 } };
}
