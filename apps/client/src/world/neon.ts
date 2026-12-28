import { TEXELS_PER_METER } from '@caravan/shared';
import { lights, uniform } from 'three/tsl';
import type { Light, Object3D } from 'three/webgpu';
import {
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
} from 'three/webgpu';
import { box, plane } from '../engine/geometry.ts';
import { bakedMaterial, loadBakedMaps, texels } from '../engine/textures.ts';

/** 관 묶음이 켜지는 방식. 값은 0(꺼짐)..1. 시각만으로 정해진다 */
export type Pulse = (t: number, seed: number) => number;

const noise = (n: number, seed: number): number => {
  const x = Math.imul(Math.floor(n) + 1, 0x27d4eb2d) ^ Math.imul(seed + 1, 0x165667b1);
  const y = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  return ((y ^ (y >>> 13)) >>> 0) / 4294967296;
};

export const steady: Pulse = () => 1;

/** 접촉 불량: 8초마다 1초쯤 더듬고 나머지는 켜져 있다. 눈이 아프지 않게 초당 3번을 넘기지 않는다 */
export const faulty: Pulse = (t, seed) => {
  const at = t + seed * 1.7;
  if (at % 8 > 1) return 1;
  return noise(at * 6, seed) > 0.45 ? 1 : 0.12;
};

/** of개가 차례로 켜진다 */
export const chase =
  (index: number, of: number, period = 0.45): Pulse =>
  (t) =>
    Math.floor(t / period) % of === index ? 1 : 0.1;

/** 차례로 쌓이며 켜졌다가 함께 꺼진다 */
export const build =
  (index: number, of: number, period = 0.4): Pulse =>
  (t) =>
    Math.floor(t / period) % (of + 2) >= index ? 1 : 0.1;

/** 천천히 밝아졌다 어두워진다 */
export const breathe: Pulse = (t, seed) => 0.65 + 0.35 * Math.sin(t * 1.6 + seed);

/** 늘 켜져 있지만 다른 관보다 어둡다 */
export const dim: Pulse = () => 0.5;

interface SignSpec {
  /** 따로 깜빡이는 묶음 1, 2, …의 방식 */
  readonly pulses: readonly Pulse[];
  /** 관의 밝기, 0..1. 주인공 간판만 1 */
  readonly bright: number;
  /** 주변에 던지는 빛 */
  readonly light: number;
  readonly power: number;
  /** 판이 없는 간판은 뒤에 받침대만 둔다. round는 둥근 판, flat은 상자를 댈 수 없는 모양 */
  readonly back: 'box' | 'rails' | 'none';
  /** 벽이 아니라 땅에 선다. 값은 다리 길이(m) */
  readonly legs?: number;
  /** 받침대 높이. 판 높이의 비율, 가운데가 0. 글자를 가로지르지 않게 둔다 */
  readonly rails?: readonly [number, number];
  /** 긴 간판은 빛을 나눈다. 판 높이의 비율 */
  readonly lights?: readonly number[];
}

const [PINK, CYAN, WARM] = [0xff2d86, 0x2fe0ff, 0xffb35c];

/** 화면에서 가장 밝은 것은 국숫집 하나다. 건물마다 주색이 하나씩 있다: 왼쪽 분홍, 가운데 호박, 오른쪽 청록 */
export const SIGNS = {
  inn: { pulses: [faulty], bright: 0.9, light: PINK, power: 11, back: 'none', lights: [0.3, -0.3] },
  noodle: { pulses: [breathe], bright: 1, light: WARM, power: 16, back: 'box', lights: [-0.3] },
  pharmacy: { pulses: [], bright: 0.65, light: CYAN, power: 4, back: 'none' },
  radio: { pulses: [build(1, 3), build(2, 3), faulty], bright: 0.6, light: CYAN, power: 4, back: 'box' },
  whale: { pulses: [breathe], bright: 0.7, light: CYAN, power: 5, back: 'rails', rails: [0.2, -0.34] },
  repair: { pulses: [], bright: 0.85, light: CYAN, power: 7, back: 'none' },
  rest: {
    pulses: [build(0, 3), build(1, 3), build(2, 3)],
    bright: 0.8,
    light: PINK,
    power: 4,
    back: 'none',
    legs: 0.75,
  },
  fish: {
    pulses: [build(0, 3), build(1, 3), build(2, 3)],
    bright: 0.55,
    light: CYAN,
    power: 3,
    back: 'rails',
  },
  moon: { pulses: [breathe], bright: 0.75, light: WARM, power: 3, back: 'none' },
  open: { pulses: [dim], bright: 1, light: WARM, power: 2, back: 'box' },
} as const satisfies Record<string, SignSpec>;
export type SignId = keyof typeof SIGNS;

export interface NeonSign {
  readonly object: Object3D;
  update(t: number): void;
}

const DEPTH = 0.16;
/** 판 뒤로 벽까지의 거리 */
const STANDOFF = 0.3;
/** 판 앞면에서 점광원까지 */
const REACH = 0.6;

/**
 * 네온 간판. 원점은 판 앞면의 가운데. 깜빡임과 주변 빛이 같은 값을 쓴다.
 * 판은 ambient(하늘빛, 달빛)만 받는다. 점광원까지 받으면 꺼진 글자 자리가 가장 밝아진다. 관이 판에 던지는 빛은 구워 둔 번짐이 맡는다.
 */
export async function createSign(id: SignId, seed: number, ambient: readonly Light[]): Promise<NeonSign> {
  const spec: SignSpec = SIGNS[id];
  const object = new Group();
  const names = [`sign/${id}`, ...spec.pulses.map((_, i) => `sign/${id}-${i + 1}`)];
  const layers = await Promise.all(names.map(loadBakedMaps));
  const base = layers[0];
  if (!base) throw new Error(`간판 그림이 없다: ${id}`);
  const { width, height } = base.a.image as { width: number; height: number };
  const [w, h] = [width / TEXELS_PER_METER, height / TEXELS_PER_METER];

  const levels = layers.map((maps, i) => {
    const level = uniform(1);
    const material = bakedMaterial(maps, { glow: level });
    material.lightsNode = lights([...ambient]);
    const mesh = new Mesh(plane(w, h), material);
    mesh.position.z = i * 0.004;
    mesh.castShadow = i === 0;
    object.add(mesh);
    return level;
  });

  const steel = new MeshStandardNodeMaterial({ color: 0x2a2e3a, roughness: 0.6 });
  const part = (pw: number, ph: number, pd: number, x: number, y: number, z: number): void => {
    const mesh = new Mesh(box(pw, ph, pd), steel);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    object.add(mesh);
  };
  if (spec.back === 'none') {
    // 네모가 아닌 판의 두께: 판의 모양대로 오린 어두운 층을 한 텍셀 간격으로 쌓는다
    const count = Math.round(DEPTH * TEXELS_PER_METER);
    const side = new MeshStandardNodeMaterial({ color: 0x2a2e3a, roughness: 0.6, alphaTest: 0.5 });
    side.opacityNode = texels(base.a).a;
    const slices = new InstancedMesh(
      plane(w, h).setAttribute('uv', new PlaneGeometry(1, 1).getAttribute('uv')),
      side,
      count,
    );
    for (let i = 0; i < count; i++) {
      slices.setMatrixAt(i, new Matrix4().makeTranslation(0, 0, -(i + 1) / TEXELS_PER_METER));
    }
    object.add(slices);
  }
  if (!spec.legs) {
    // 변압기 상자와 거기서 판으로 가는 전선
    const x = w / 2 + 0.22;
    part(0.26, 0.34, 0.14, x, h * 0.2, -STANDOFF + 0.05);
    part(0.05, 0.5, 0.05, x, h * 0.2 + 0.4, -STANDOFF + 0.03);
    part(0.3, 0.05, 0.05, x - 0.18, h * 0.2 - 0.08, -STANDOFF + 0.08);
  }
  if (spec.back === 'box') part(w, h, DEPTH, 0, 0, -DEPTH / 2 - 0.004);
  if (spec.back === 'rails') {
    for (const y of spec.rails ?? [0.2, -0.2]) part(w * 0.8, 0.05, 0.05, 0, y * h, -0.08);
  }
  for (const x of [-w * 0.3, w * 0.3]) {
    if (spec.legs) part(0.09, h * 0.8 + spec.legs, 0.09, x, -h * 0.1 - spec.legs / 2, -0.06);
    else part(0.07, 0.07, STANDOFF, x, h * 0.2, -STANDOFF / 2 - 0.02);
  }

  const spots = (spec.lights ?? [-0.1]).map((y, _, all) => {
    const light = new PointLight(spec.light, 0, 8);
    // 간판 가까이에 두어 빛이 간판 자리에서부터 번진다
    light.position.set(0, h * y, REACH);
    object.add(light);
    return { light, power: spec.power / all.length };
  });

  return {
    object,
    update(t) {
      let sum = 1;
      levels.forEach((level, i) => {
        const pulse = spec.pulses[i - 1];
        const lit = pulse ? pulse(t, seed) : 1;
        level.value = lit * spec.bright;
        sum += lit - 1;
      });
      // 묶음 하나가 꺼져도 간판 전체 빛은 조금만 줄어든다
      for (const { light, power } of spots) light.intensity = power * Math.max(0.6, 1 + (sum - 1) * 0.12);
    },
  };
}
