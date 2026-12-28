import { createRng, TEXELS_PER_METER } from '@caravan/shared';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
} from 'three/webgpu';
import type { Params } from '../engine/params.ts';
import { loadBaked } from '../engine/textures.ts';
import type { Stage } from './stage.ts';

/** 견본실: 구운 재질을 조명, 그림자, 움직이는 네온 아래에서 본다. */
export async function createStudio({ seed, hour }: Params): Promise<Stage> {
  const scene = new Scene();
  scene.background = new Color(0x141a33);

  const [map, normalMap, emissiveMap] = await Promise.all(
    (['a', 'n', 'e'] as const).map((m) => loadBaked('test/panels', m)),
  );
  if (!map || !normalMap || !emissiveMap) throw new Error('견본 텍스처가 없다');
  const panel = new MeshStandardNodeMaterial({
    map,
    normalMap,
    emissiveMap,
    emissive: 0xffffff,
    roughness: 0.7,
    alphaTest: 0.5,
  });
  const plain = new MeshStandardNodeMaterial({ color: 0x3c3e4a, roughness: 0.9 });

  const ground = new Mesh(new PlaneGeometry(40, 40), plain);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const [w, h] = [96 / TEXELS_PER_METER, 64 / TEXELS_PER_METER];
  for (const x of [-w, 0, w]) {
    const wall = new Mesh(new PlaneGeometry(w, h), panel);
    wall.position.set(x, h / 2, 0);
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
  }

  const rng = createRng(seed);
  for (let i = 0; i < 8; i++) {
    const size = 0.25 * (1 + Math.floor(rng() * 4));
    const box = new Mesh(new BoxGeometry(size, size, size), plain);
    box.position.set((rng() - 0.5) * 10, size / 2, 1 + rng() * 3);
    box.castShadow = box.receiveShadow = true;
    scene.add(box);
  }

  // 정오에 1, 한밤에 0
  const day = Math.max(0, Math.cos(((hour - 12) / 12) * Math.PI));
  scene.add(new HemisphereLight(0x6078c8, 0x3a2840, 0.6 + day));
  const sun = new DirectionalLight(new Color(0x8aa0ff).lerp(new Color(0xfff0d8), day), 1 + 2 * day);
  sun.position.set(-6, 9, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
  scene.add(sun);

  const neon = new PointLight(0xff2d86, 30, 9);
  scene.add(neon);
  return {
    scene,
    focus: { x: 0, y: 1.25, z: 0 },
    update(t) {
      neon.position.set(Math.sin(t * 0.8) * 4, 1.6, 1.2);
    },
  };
}
