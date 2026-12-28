import type { Material } from 'three/webgpu';
import { Light, Mesh, MeshStandardNodeMaterial, Scene, Vector3 } from 'three/webgpu';
import { seeThrough } from '../engine/dither.ts';
import { box, plane } from '../engine/geometry.ts';
import type { Lamp } from '../engine/lamps.ts';
import { LampPool, LIT } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import type { Params } from '../engine/params.ts';
import type { BakedMaps } from '../engine/textures.ts';
import { bakedMaterial, loadBakedMaps } from '../engine/textures.ts';
import type { Wetness } from '../engine/wet.ts';
import { Mirror, mirrored } from '../engine/wet.ts';
import { Air } from '../world/air.ts';
import type { Building } from '../world/parts.ts';
import type { Floor, Shelter, Vent } from '../world/weather.ts';
import { createRain, createSplashes, createSteam } from '../world/weather.ts';
import { createWire } from '../world/wires.ts';
import type { Stage } from './stage.ts';

type Vec = readonly [x: number, y: number, z: number];

/** 견본 장면을 짓는 도구. 상자의 x는 가운데, y는 바닥, z는 앞면 */
export class StageSet<Id extends string> {
  readonly scene = new Scene();
  readonly air: Air;
  readonly #mirror: Mirror | undefined;
  readonly #raining: boolean;
  readonly #floors: Floor[] = [];
  readonly #vents: Vent[] = [];
  readonly #shelters: Shelter[] = [];
  #wires = 0;
  #fittings: Material | undefined;
  readonly #materials: Readonly<Record<Id, Material>>;
  readonly #maps: Readonly<Record<Id, BakedMaps>>;
  readonly #steel = new MeshStandardNodeMaterial({ color: 0x3a3f50, roughness: 0.6 });

  private constructor(
    materials: Readonly<Record<Id, Material>>,
    maps: Readonly<Record<Id, BakedMaps>>,
    { hour, weather }: Params,
    mirror?: Mirror,
  ) {
    this.#maps = maps;
    this.#mirror = mirror;
    this.#raining = weather === 'rain';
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
        const maps = await loadBakedMaps(`street/${id}`);
        const material = bakedMaterial(maps);
        if (id === 'asphalt' || id === 'paver') mirror?.soak(material);
        return { id, material, maps };
      }),
    );
    return new StageSet(
      Object.fromEntries(loaded.map(({ id, material }) => [id, material])) as unknown as Record<Id, Material>,
      Object.fromEntries(loaded.map(({ id, maps }) => [id, maps])) as unknown as Record<Id, BakedMaps>,
      params,
      mirror,
    );
  }

  put(id: Id, w: number, h: number, d: number, x: number, y: number, z: number): void {
    const mesh = this.#add(new Mesh(box(w, h, d, x), this.#materials[id]), [x, y + h / 2, z - d / 2]);
    // 젖은 바닥은 거울 자신이라 비출 수 없다
    if (id !== 'asphalt' && id !== 'paver') mirrored(mesh);
    else this.#rainedOn(w, d, x, y + h, z);
  }

  /** 카메라 바로 앞의 실루엣. 주인공을 가리면 그 둘레가 비워진다 */
  front(id: Id, w: number, h: number, d: number, x: number, y: number, z: number): void {
    const material = bakedMaterial(this.#maps[id]);
    seeThrough(material);
    mirrored(this.#add(new Mesh(box(w, h, d, x), material), [x, y + h / 2, z - d / 2]));
  }

  /** 앞 가장자리가 z인 바닥 */
  floor(id: Id, w: number, d: number, x: number, y: number, z: number): void {
    const mesh = new Mesh(plane(w, d), this.#materials[id]);
    mesh.rotation.x = -Math.PI / 2;
    this.#add(mesh, [x, y, z - d / 2]);
    mesh.castShadow = false;
    this.#rainedOn(w, d, x, y, z);
  }

  /** 어두운 철물. 자리는 상자의 가운데 */
  steel(w: number, h: number, d: number, at: Vec): void {
    this.#add(new Mesh(box(w, h, d), this.#steel), at);
  }

  /** 부품으로 지은 건물들을 재질마다 한 덩어리로 세운다 */
  async raise(building: Building<Id>): Promise<void> {
    this.#fittings ??= bakedMaterial(await loadBakedMaps('parts/fittings'));
    const fittings = this.#fittings;
    for (const [id, geometry] of building.shapes()) {
      const material =
        id === 'steel' ? this.#steel : id === 'fittings' ? fittings : this.#materials[id as Id];
      mirrored(this.#add(new Mesh(geometry, material), [0, 0, 0]));
    }
  }

  /** 바람에 흔들리는 전선. at은 묶인 두 끝의 가운데 */
  wire(w: number, at: Vec, sag = 0.45): void {
    const wire = createWire(w, sag, this.#wires++);
    wire.position.set(...at);
    this.scene.add(wire);
  }

  /** 김이 나오는 곳. late는 되풀이를 어긋나게 하는 초 */
  steam(at: Vec | Vector3, thick: number, late: number, shown?: Vent['shown']): void {
    this.#vents.push({
      at: at instanceof Vector3 ? at : new Vector3(...at),
      thick,
      late,
      ...(shown && { shown }),
    });
  }

  /** 비가 들지 않는 방 */
  shelter(opened: Shelter['opened']): void {
    this.#shelters.push({ ...LIT.room, opened });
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
  async finish(focus: Point, fogFrom: number, update: (t: number) => void): Promise<Stage> {
    const lamps = new LampPool(this.scene);
    const { now } = this.air;
    if (this.#vents.length) this.scene.add(...(await createSteam(now, lamps, this.#vents)));
    if (this.#raining)
      this.scene.add(createRain(now, lamps, this.#shelters), ...createSplashes(now, lamps, this.#floors));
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

  /** 카메라가 보는 만큼만 물방울이 튄다 */
  #rainedOn(w: number, d: number, x: number, y: number, z: number): void {
    this.#floors.push({
      left: x - w / 2,
      right: x + w / 2,
      back: Math.max(z - d, -8),
      front: Math.min(z, 7),
      y,
    });
  }

  #add(mesh: Mesh, at: Vec): Mesh {
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }
}
