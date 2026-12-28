import { Color, DirectionalLight, HemisphereLight, Vector3 } from 'three/webgpu';
import { crispShadow } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import type { Weather } from '../engine/params.ts';
import type { Grade } from './grade.ts';
import { blendGrade, GRADES } from './grade.ts';

/** 한 시각의 하늘과 공기 */
interface Moment {
  readonly hour: number;
  /** 위에서 오는 하늘빛, 아래에서 되비치는 빛, 그 세기 */
  readonly sky: number;
  readonly ground: number;
  readonly fill: number;
  /** 해나 달 */
  readonly key: number;
  readonly power: number;
  readonly from: readonly [x: number, y: number, z: number];
  /** 먼 것이 잠기는 색 */
  readonly fog: number;
  /** 1m에 짙어지는 정도 */
  readonly density: number;
  readonly grade: Grade;
}

/** 물네온 거리의 하루. (docs/design/02-art-bible.md §6의 어둠과 중간 사이에서 고른다) */
const NEON_DAY: readonly Moment[] = [
  // 달은 왼쪽 옆에서 스친다: 벽의 이음매와 사람의 어깨가 드러난다
  {
    hour: 5,
    sky: 0x6a78c8,
    ground: 0x2c2444,
    fill: 0.62,
    key: 0x8fa4f0,
    power: 1.1,
    from: [-9, 10, 2.5],
    fog: 0x2b3068,
    density: 0.034,
    grade: GRADES.night,
  },
  {
    hour: 7,
    sky: 0x9a8cc4,
    ground: 0x4a3a58,
    fill: 1.3,
    key: 0xffb898,
    power: 1.5,
    from: [10, 5, 3],
    fog: 0x7d6c98,
    density: 0.045,
    grade: GRADES.dawn,
  },
  {
    hour: 10,
    sky: 0xa8b8e0,
    ground: 0x6a6478,
    fill: 1.9,
    key: 0xfff0dc,
    power: 2.4,
    from: [5, 11, 5],
    fog: 0x8c98bc,
    density: 0.026,
    grade: GRADES.day,
  },
  {
    hour: 15.5,
    sky: 0xa8b4dc,
    ground: 0x6c6274,
    fill: 1.8,
    key: 0xffecd0,
    power: 2.4,
    from: [-6, 10, 5],
    fog: 0x9298b8,
    density: 0.026,
    grade: GRADES.day,
  },
  {
    hour: 18.5,
    sky: 0x9078b8,
    ground: 0x4c3450,
    fill: 1.0,
    key: 0xff9560,
    power: 1.9,
    from: [-10, 5, 2.5],
    fog: 0x7a5084,
    density: 0.036,
    grade: GRADES.dusk,
  },
  {
    hour: 20.5,
    sky: 0x6a78c8,
    ground: 0x2c2444,
    fill: 0.62,
    key: 0x8fa4f0,
    power: 1.1,
    from: [-9, 10, 2.5],
    fog: 0x2b3068,
    density: 0.034,
    grade: GRADES.night,
  },
];

const THICKER: Record<Weather, number> = { clear: 1, rain: 1.7, fog: 2.8, dust: 2 };
/** 구름이 해와 달을 가리는 정도 */
const VEIL: Record<Weather, number> = { clear: 1, rain: 0.45, fog: 0.3, dust: 0.6 };

export interface Weathering {
  readonly sky: Color;
  readonly ground: Color;
  readonly fill: number;
  readonly key: Color;
  readonly power: number;
  readonly from: Vector3;
  readonly fog: Color;
  readonly density: number;
  readonly grade: Grade;
  /** 구름이 덮은 정도, 0..1. 별과 빛줄기가 사라진다 */
  readonly cover: number;
}

export function weatherAt(hour: number, weather: Weather): Weathering {
  const next = NEON_DAY.findIndex((m) => m.hour > hour);
  const b = NEON_DAY[Math.max(next, 0)];
  const a = NEON_DAY[next < 0 ? NEON_DAY.length - 1 : (next + NEON_DAY.length - 1) % NEON_DAY.length];
  if (!a || !b) throw new Error('시각표가 비었다');
  const span = (b.hour - a.hour + 24) % 24;
  const f = ((hour - a.hour + 24) % 24) / span;
  const mix = (p: number, q: number): number => p + (q - p) * f;
  const blend = (p: number, q: number): Color => new Color(p).lerp(new Color(q), f);
  return {
    sky: blend(a.sky, b.sky),
    ground: blend(a.ground, b.ground),
    fill: mix(a.fill, b.fill),
    key: blend(a.key, b.key),
    power: mix(a.power, b.power) * VEIL[weather],
    from: new Vector3(...a.from).lerp(new Vector3(...b.from), f).normalize(),
    fog: blend(a.fog, b.fog),
    density: mix(a.density, b.density) * THICKER[weather],
    grade: blendGrade(a.grade, b.grade, f),
    cover: 1 - VEIL[weather],
  };
}

/** 하늘빛, 해나 달, 안개. 간판의 판은 `ambient`만 받는다 */
export class Air {
  readonly #sky = new HemisphereLight();
  readonly #key = new DirectionalLight();
  readonly now: Weathering;
  /** 갓레이를 만드는 빛. 지역마다 하나 */
  get key(): DirectionalLight {
    return this.#key;
  }
  readonly ambient = [this.#sky, this.#key] as const;
  readonly lights = [this.#sky, this.#key, this.#key.target] as const;

  constructor(hour: number, weather: Weather) {
    this.now = weatherAt(hour, weather);
    this.#sky.color.copy(this.now.sky);
    this.#sky.groundColor.copy(this.now.ground);
    this.#sky.intensity = this.now.fill;
    this.#key.color.copy(this.now.key);
    this.#key.intensity = this.now.power;
    crispShadow(this.#key, 2048);
    this.#key.shadow.autoUpdate = false;
    this.#key.shadow.bias = -0.0015;
    Object.assign(this.#key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
  }

  /** 그림자 지도를 초점에 맞춘다. 2m 칸으로만 옮겨 그림자 가장자리가 흐르지 않게 한다 */
  update(focus: Point, redraw = true): void {
    const snap = (v: number): number => Math.round(v / 2) * 2;
    this.#key.target.position.set(snap(focus.x), snap(focus.y), snap(focus.z) - 4);
    this.#key.position.copy(this.now.from).multiplyScalar(45).add(this.#key.target.position);
    this.#key.shadow.needsUpdate = redraw;
  }
}
