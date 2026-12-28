import type { Material } from 'three/webgpu';
import { Light, Mesh, MeshStandardNodeMaterial, Scene } from 'three/webgpu';
import { box, plane } from '../engine/geometry.ts';
import type { Lamp } from '../engine/lamps.ts';
import { LampPool } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import type { Params } from '../engine/params.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';
import type { Wetness } from '../engine/wet.ts';
import { Mirror, mirrored } from '../engine/wet.ts';
import { Air } from '../world/air.ts';
import type { Stage } from './stage.ts';

type Vec = readonly [x: number, y: number, z: number];

/** 견본 장면을 짓는 도구. 상자의 x는 가운데, y는 바닥, z는 앞면 */
export class StageSet<Id extends string> {
  readonly scene = new Scene();
  readonly air: Air;
  readonly #mirror: Mirror | undefined;
  readonly #materials: Readonly<Record<Id, Material>>;
  readonly #steel = new MeshStandardNodeMaterial({ color: 0x3a3f50, roughness: 0.6 });

  private constructor(materials: Readonly<Record<Id, Material>>, { hour, weather }: Params, mirror?: Mirror) {
    this.#mirror = mirror;
    if (mirror) this.scene.add(mirror.target);
    this.#materials = materials;
    this.air = new Air(hour, weather);
    this.scene.background = this.air.now.fog;
    mirror?.sky.value.copy(this.air.now.fog);
    this.scene.add(...this.air.lights);
  }

  /** wet을 주면 아스팔트와 보도블록이 젖는다 */
  static async load<Id extends string>(
    ids: readonly Id[],
    params: Params,
    wet?: Wetness,
  ): Promise<StageSet<Id>> {
    const mirror = wet && new Mirror(wet);
    const loaded = await Promise.all(
      ids.map(async (id) => {
        const material = bakedMaterial(await loadBakedMaps(`street/${id}`));
        if (id === 'asphalt' || id === 'paver') mirror?.soak(material);
        return [id, material] as const;
      }),
    );
    return new StageSet(Object.fromEntries(loaded) as unknown as Record<Id, Material>, params, mirror);
  }

  put(id: Id, w: number, h: number, d: number, x: number, y: number, z: number): void {
    const mesh = this.#add(new Mesh(box(w, h, d, x), this.#materials[id]), [x, y + h / 2, z - d / 2]);
    // 젖은 바닥은 거울 자신이라 비출 수 없다
    if (id !== 'asphalt' && id !== 'paver') mirrored(mesh);
  }

  /** 앞 가장자리가 z인 바닥 */
  floor(id: Id, w: number, d: number, x: number, y: number, z: number): void {
    const mesh = new Mesh(plane(w, d), this.#materials[id]);
    mesh.rotation.x = -Math.PI / 2;
    this.#add(mesh, [x, y, z - d / 2]);
    mesh.castShadow = false;
  }

  /** 어두운 철물. 자리는 상자의 가운데 */
  steel(w: number, h: number, d: number, at: Vec): void {
    this.#add(new Mesh(box(w, h, d), this.#steel), at);
  }

  /** 앞을 가로지르는 전선. 1텍셀보다 조금 굵어 그림자가 부서지므로 드리우지 않는다 */
  wire(w: number, at: Vec): void {
    this.#add(new Mesh(box(w, 0.04, 0.04), this.#steel), at).castShadow = false;
  }

  /** 빛나는 등갓과 거기서 나오는 빛. offset은 등갓에서 빛까지. 빛이 없으면 이웃한 등의 빛에 얹힌다 */
  lamp(color: number, size: Vec, at: Vec, light?: Lamp, offset: Vec = [0, 0, 0]): void {
    const material = new MeshStandardNodeMaterial({ color: 0x000000, emissive: color });
    const mesh = new Mesh(box(...size), material);
    mesh.position.set(...at);
    if (light) {
      light.position.set(...offset);
      mesh.add(light);
    }
    this.scene.add(mirrored(mesh));
  }

  light(light: Lamp, at: Vec): void {
    light.position.set(...at);
    this.scene.add(light);
  }

  /** 장면을 다 지은 뒤 부른다. 안개는 fogFrom보다 뒤에만 낀다 */
  finish(focus: Point, fogFrom: number, update: (t: number) => void): Stage {
    const lamps = new LampPool(this.scene);
    this.scene.traverse((o) => {
      if (o instanceof Light) mirrored(o);
    });
    const { fog: color, density } = this.air.now;
    return {
      scene: this.scene,
      focus,
      air: this.air,
      lamps,
      ...(this.#mirror && { mirror: this.#mirror }),
      fog: { color, density, lamps, from: fogFrom },
      update,
    };
  }

  #add(mesh: Mesh, at: Vec): Mesh {
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }
}
