import { TEXELS_PER_METER } from '@caravan/shared';
import { Group, Mesh } from 'three/webgpu';
import { plane } from '../engine/geometry.ts';
import { Lamp } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';

export interface Route {
  /** 지나가는 길의 가운데 */
  readonly at: Point;
  /** 가운데에서 양쪽으로 보이지 않게 되는 거리, m */
  readonly reach: number;
  /** m/s */
  readonly speed: number;
  /** 다 지나간 뒤 다음 배달까지, 초 */
  readonly rest: number;
}

/** 시각만으로 정해지는 자리. 쉬는 동안은 null */
export function droneAt(t: number, { at, reach, speed, rest }: Route): Point | null {
  const pass = (reach * 2) / speed;
  const along = ((t % (pass + rest)) + pass + rest) % (pass + rest);
  if (along > pass) return null;
  return {
    x: at.x - reach + along * speed,
    y: at.y + Math.sin(along * 2.2) * 0.09 + Math.sin(along * 0.9) * 0.12,
    z: at.z,
  };
}

export interface Drone {
  readonly object: Group;
  update(t: number): void;
}

/** 거리를 지나가는 배달 드론. 배 밑의 등이 아래를 비춘다 */
export async function createDrone(route: Route): Promise<Drone> {
  const object = new Group();
  const [body, ...blades] = await Promise.all(
    ['fx/drone', 'fx/drone-1', 'fx/drone-2'].map(async (id) => {
      const maps = await loadBakedMaps(id);
      const { width, height } = maps.a.image as { width: number; height: number };
      const mesh = new Mesh(plane(width / TEXELS_PER_METER, height / TEXELS_PER_METER), bakedMaterial(maps));
      object.add(mesh);
      return mesh;
    }),
  );
  if (body) body.castShadow = true;
  const lamp = new Lamp(0xffb35c, 3, 6);
  lamp.position.set(0, -1, 0.4);
  object.add(lamp);
  return {
    object,
    update(t) {
      const at = droneAt(t, route);
      object.visible = at !== null;
      lamp.level = at ? 1 : 0;
      if (at) object.position.set(at.x, at.y, at.z);
      blades.forEach((mesh, i) => {
        mesh.visible = Math.floor(t * 15) % blades.length === i;
      });
    },
  };
}
