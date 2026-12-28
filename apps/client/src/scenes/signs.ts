import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { Color, DirectionalLight, HemisphereLight, Mesh, PointLight, Scene } from 'three/webgpu';
import { box, plane } from '../engine/geometry.ts';
import type { Params } from '../engine/params.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import type { Stage } from './stage.ts';

const IDS = [
  'asphalt',
  'paver',
  'concrete',
  'shutter',
  'wall-tile',
  'glass',
  'tarp',
  'brick',
  'wood',
  'corrugated',
  'rust-plate',
] as const;
type Id = (typeof IDS)[number];

/** 간판 견본: 깊이가 다른 상가 세 채에 간판 10종을 건다 */
const PLACES: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['inn', -9.1, 4.3, -0.6],
  ['whale', -5.9, 6.3, -1.2],
  ['moon', -4.6, 3.5, -0.9],
  ['rest', -6.2, 1.35, 0.4],
  ['radio', 0.4, 6.5, -1.9],
  ['noodle', 0.6, 3.75, -1.5],
  ['open', 2.0, 1.7, -2.1],
  ['fish', 6.1, 5.9, -0.8],
  ['pharmacy', 9.0, 5.6, -0.7],
  ['repair', 7.2, 3.5, -0.6],
];

export async function createSigns({ seed }: Params): Promise<Stage> {
  const loaded = await Promise.all(
    IDS.map(async (id) => [id, bakedMaterial(await loadBakedMaps(`street/${id}`))] as const),
  );
  const materials = Object.fromEntries(loaded) as Record<Id, MeshStandardNodeMaterial>;
  const scene = new Scene();
  scene.background = new Color(0x141a33);

  /** x는 가운데, y는 바닥, z는 앞면 */
  const put = (id: Id, w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const mesh = new Mesh(box(w, h, d, x), materials[id]);
    mesh.position.set(x, y + h / 2, z - d / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const road = new Mesh(plane(40, 14), materials.asphalt);
  road.rotation.x = -Math.PI / 2;
  road.position.z = 9;
  road.receiveShadow = true;
  scene.add(road);
  put('paver', 40, 0.16, 6, 0, 0, 2);

  // 왼쪽: 여관과 목욕탕
  put('brick', 7.4, 2.8, 3, -6.9, 0, -1.4);
  put('concrete', 7.6, 0.25, 3.3, -6.9, 2.8, -1.3);
  put('concrete', 7.4, 5.4, 3, -6.9, 3.05, -1.6);
  // 가운데: 국숫집. 한 걸음 물러나 있다
  put('wall-tile', 6.2, 2.9, 3, 0.2, 0, -2.6);
  put('glass', 4, 3, 0.3, 1.8, 0.16, -2.45);
  put('concrete', 6.4, 0.25, 3.3, 0.2, 2.9, -2.4);
  put('wood', 6.2, 4.6, 3, 0.2, 3.15, -2.6);
  // 오른쪽: 수리점과 약방
  put('shutter', 5, 2.7, 3, 6.4, 0, -1.3);
  put('concrete', 1.6, 2.9, 3, 9.6, 0, -1.1);
  put('concrete', 7.4, 0.25, 3.3, 6.9, 2.8, -1.0);
  put('corrugated', 7.2, 4.8, 3, 6.9, 3.05, -1.2);

  const sky = new HemisphereLight(0x7078b8, 0x2c2038, 1.0);
  scene.add(sky);
  const key = new DirectionalLight(0x9aa4ec, 0.9);
  key.position.set(-7, 11, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 12, bottom: -8, near: 1, far: 34 });
  scene.add(key);
  const spill = new PointLight(0xffa050, 7, 6);
  spill.position.set(1.6, 1.3, -1.4);
  scene.add(spill);

  const signs = await Promise.all(
    PLACES.map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, seed * 31 + i, [sky, key]);
      sign.object.position.set(x, y, z);
      scene.add(sign.object);
      return sign;
    }),
  );
  return {
    scene,
    focus: { x: 0, y: 3.4, z: 0 },
    update(t) {
      for (const sign of signs) sign.update(t);
    },
  };
}
