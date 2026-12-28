import { cubeTexture, texture, vec2 } from 'three/tsl';
import type { DepthTexture, Light, LightShadow, Node, Scene } from 'three/webgpu';
import { Color, Object3D, PointLight, Vector3, Vector4 } from 'three/webgpu';
import type { Point } from './lens.ts';

/** 한 화면에 켜는 점광원의 수. (docs/design/02-art-bible.md §5) */
export const LAMP_SLOTS = 12;

/**
 * 빛나는 물건이 주변에 던지는 빛. 진짜 점광원이 아니라 후보다: 중요한 것만 `LampPool`이 켠다.
 * 물건에 붙이면 함께 움직인다.
 */
export class Lamp extends Object3D {
  readonly color: Color;
  readonly power: number;
  /** 빛이 닿는 거리, m */
  readonly reach: number;
  /** 그림자를 드리우는 창 하나. 장면에 하나만 둔다 */
  readonly casts: boolean;
  /** 정해 둔 자리. 방 안의 재질이 이 자리의 빛만 받게 할 때 쓴다. 다른 등과 다투지 않는다 */
  readonly slot: number | undefined;

  /** 깜빡임, 0..1. 고를 때는 보지 않는다: 깜빡일 때마다 다른 빛과 자리를 바꾸면 안 된다 */
  level = 1;

  /** 자리를 비켜 주는 정도, 0..1. 깜빡임과 달리 고를 때도 본다: 0이면 없는 등이다 */
  share = 1;

  constructor(color: number, power: number, reach: number, casts = false, slot = casts ? 0 : undefined) {
    super();
    this.color = new Color(color);
    this.power = power;
    this.reach = reach;
    this.casts = casts;
    this.slot = slot;
  }
}

/** 화면의 절반 폭과 절반 높이보다 조금 넓은 상자, m. 이 안에서는 거리로 깎지 않는다 */
const NEAR = { x: 10, y: 6, z: 8 };

/** 초점에서 본 중요도. 빛이 닿는 거리만큼 상자에서 멀어지면 0 */
export function importance(
  lamp: { power: number; reach: number; share?: number },
  at: Point,
  focus: Point,
): number {
  const beyond = (axis: 'x' | 'y' | 'z'): number =>
    Math.max(0, Math.abs(at[axis] - focus[axis]) - NEAR[axis]);
  // 먼 골목의 빛은 화면에 작게라도 보이므로 천천히 줄인다
  const away = Math.hypot(beyond('x'), beyond('y'), beyond('z') * 0.35);
  const inside = 1 - Math.hypot(at.x - focus.x, at.z - focus.z) * 0.02;
  return lamp.power * (lamp.share ?? 1) * Math.max(0, 1 - away / (lamp.reach + 2)) * Math.max(0.2, inside);
}

/**
 * 켤 것과 그 밝기(0..1). 자리를 다투는 둘은 중요도가 같아지는 순간 둘 다 0이다.
 * 그래서 시간을 재지 않아도 바뀌는 순간이 보이지 않고, 같은 자리에서는 언제나 같은 그림이 된다.
 */
export function shares(scores: readonly number[], slots: number): number[] {
  const cut = [...scores].sort((a, b) => b - a)[slots] ?? 0;
  return scores.map((score) => {
    if (score <= cut || score <= 0) return 0;
    const f = cut > 0 ? Math.min(1, (score - cut) / (cut * 0.6)) : 1;
    return f * f * (3 - 2 * f);
  });
}

type FilterInput = { depthTexture: DepthTexture; shadowCoord: Node<'vec3'> };
type CubeInput = { depthTexture: DepthTexture; bd3D: Node<'vec3'>; dp: Node<'float'> };
/** 텍셀마다 한 번만 묻는다. three의 기본 필터는 화면 픽셀마다 흩뜨려 텍셀 안에 얼룩을 만든다 */
const plainShadow = ({ depthTexture, shadowCoord }: FilterInput): Node<'float'> => {
  const { width } = depthTexture.image as { width: number };
  // 가장자리가 텍셀 가운데를 스치면 점선이 된다. 네 곳의 평균이면 고른 반그늘 한 줄이 된다
  const taps = [-0.75, 0.75].flatMap((x) =>
    [-0.75, 0.75].map(
      (y) =>
        texture(depthTexture, shadowCoord.xy.add(vec2(x / width, y / width))).compare(
          shadowCoord.z,
        ) as unknown as Node<'float'>,
    ),
  );
  return taps.reduce((sum, tap) => sum.add(tap)).mul(0.25);
};
const plainCubeShadow = ({ depthTexture, bd3D, dp }: CubeInput): Node<'float'> =>
  cubeTexture(depthTexture as never, bd3D).compare(dp) as unknown as Node<'float'>;

/** 보이지 않지만 빛은 막는 것. 단면 보기에서 사라진 지붕과 앞벽이 여기에 남는다 */
export const SHADOW_ONLY = 2;

/** 텍셀 크기로 끊긴 그림자. 재질 쪽의 짝은 `engine/textures.ts`의 `texelLit` */
export function crispShadow(light: Light & { shadow?: LightShadow }, size: number): void {
  const { shadow } = light;
  if (!shadow) throw new Error('그림자가 없는 빛이다');
  light.castShadow = true;
  shadow.mapSize.set(size, size);
  // 비워 두면 three가 보는 카메라의 레이어를 따라간다: 거울이 먼저 그리면 벽의 그림자가 사라진다
  shadow.camera.layers.enable(1);
  shadow.camera.layers.enable(SHADOW_ONLY);
  const cube = light instanceof PointLight;
  shadow.filterNode = (cube ? plainCubeShadow : plainShadow) as unknown as LightShadow['filterNode'];
}

/**
 * 켜진 등의 목록: 자리와 닿는 거리, 색 × 밝기. 화면에 장면은 하나뿐이라 한 벌만 둔다.
 * 안개와 비, 그리고 등보다 먼저 만들어지는 인물의 재질이 읽는다
 */
export const LIT = {
  spots: Array.from({ length: LAMP_SLOTS }, () => new Vector4(0, -1000, 0, 1)),
  glows: Array.from({ length: LAMP_SLOTS }, () => new Vector3()),
  /** 벽으로 막힌 방. 안에 있는 사람은 안의 등에만 물든다. 방이 없으면 땅속 먼 곳에 접어 둔다 */
  room: { low: new Vector3(0, -1000, 0), high: new Vector3(0, -1000, 0) },
};

/** 점광원 자리는 처음에 다 만들어 둔다. 수가 바뀌면 three가 모든 재질을 다시 컴파일한다 */
export class LampPool {
  /** 안개가 읽는 켜진 빛: 자리와 닿는 거리, 색 × 밝기 */
  readonly spots = LIT.spots;
  readonly glows = LIT.glows;
  readonly #lamps: Lamp[] = [];
  readonly #slots: PointLight[];
  readonly #holders: (Lamp | null)[];
  readonly #at = new Vector3();

  /** 장면을 다 지은 뒤에 만든다: 그때 있는 `Lamp`를 모은다 */
  constructor(scene: Scene) {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof Lamp) this.#lamps.push(o);
    });
    const casters = this.#lamps.filter(({ casts }) => casts);
    if (casters.length > 1) throw new Error('그림자를 드리우는 등은 하나만 둔다');
    const slots = this.#lamps.flatMap(({ slot }) => slot ?? []);
    if (new Set(slots).size < slots.length) throw new Error('두 등이 같은 자리를 정했다');
    this.#slots = Array.from({ length: LAMP_SLOTS }, () => new PointLight(0xffffff, 0, 1));
    this.#holders = this.#slots.map(() => null);
    const [first] = this.#slots;
    if (casters.length && first) {
      crispShadow(first, 1024);
      // 거울까지 두 번 그리지 않게 프레임마다 한 번만 신호를 준다
      first.shadow.autoUpdate = false;
      first.shadow.bias = -0.004;
    }
    scene.add(...this.#slots);
  }

  /** 정해 둔 자리의 빛. `Lamp.slot`과 같은 번호다 */
  fixed(slots: readonly number[]): PointLight[] {
    return this.#slots.filter((_, i) => slots.includes(i));
  }

  get size(): number {
    return this.#lamps.length;
  }

  update(focus: Point, redraw = true): void {
    const scores = this.#lamps.map((lamp) =>
      lamp.slot !== undefined ? Number.MAX_VALUE : importance(lamp, lamp.getWorldPosition(this.#at), focus),
    );
    const [first] = this.#slots;
    if (first) first.shadow.needsUpdate = redraw;
    const parts = shares(scores, LAMP_SLOTS);
    const lit = new Set(this.#lamps.filter((_, i) => (parts[i] ?? 0) > 0));
    this.#holders.forEach((lamp, i) => {
      if (lamp && !lit.has(lamp)) this.#holders[i] = null;
    });
    const kept = new Set(this.#lamps.map(({ slot }) => slot));

    for (const lamp of lit) {
      if (this.#holders.includes(lamp)) continue;
      const free = lamp.slot ?? this.#holders.findIndex((held, i) => !held && !kept.has(i));
      this.#holders[free] = lamp;
    }
    this.#slots.forEach((light, i) => {
      const lamp = this.#holders[i];
      light.intensity = lamp
        ? lamp.power * lamp.level * lamp.share * (parts[this.#lamps.indexOf(lamp)] ?? 0)
        : 0;
      if (lamp) {
        lamp.getWorldPosition(light.position);
        light.color.copy(lamp.color);
        light.distance = lamp.reach;
      }
      this.spots[i]?.set(light.position.x, light.position.y, light.position.z, light.distance);
      this.glows[i]?.set(light.color.r, light.color.g, light.color.b).multiplyScalar(light.intensity);
    });
  }
}
