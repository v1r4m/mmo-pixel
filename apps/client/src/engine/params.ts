import type { Exterior, Paint, Seat } from '@caravan/shared';
import { BARE, exteriorFrom, FIRST_HOME, layoutFrom, PLAIN, paintFrom, trouble } from '@caravan/shared';
import { TIERS } from './quality.ts';

export const VIEWS = ['final', 'albedo', 'normal', 'light'] as const;
export type View = (typeof VIEWS)[number];

export const QUALITIES = ['auto', ...TIERS] as const;

export const WEATHERS = ['clear', 'rain', 'fog', 'dust'] as const;
export type Weather = (typeof WEATHERS)[number];

export const HERO_CLIPS = ['idle', 'walk', 'run', 'sit', 'lie', 'lean', 'recline'] as const;
export interface HeroSpot {
  readonly x: number;
  readonly z: number;
  readonly way: number;
  readonly clip: (typeof HERO_CLIPS)[number];
}

function heroSpot(text: string | null): HeroSpot | null {
  if (text === null) return null;
  const [x, z, way, name = 'idle'] = text.split(',');
  const clip = HERO_CLIPS.find((c) => c === name);
  const spot = [x, z, way].map((v) => (v ? Number(v) : Number.NaN)) as [number, number, number];
  if (!clip || !spot.every(Number.isFinite)) throw new Error(`hero: x,z,방향,동작 형식이 아니다 (${text})`);
  return { x: spot[0], z: spot[1], way: spot[2], clip };
}

function layoutOf(code: string | null): readonly Seat[] {
  if (code === null) return FIRST_HOME;
  const layout = layoutFrom(code);
  const wrong = layout.length < code.split(' ').length ? 'kind' : trouble(layout);
  if (wrong) throw new Error(`layout: 놓을 수 없는 배치다 (${wrong})`);
  return layout;
}

function paintOf(code: string | null): Paint {
  const paint = code === null ? PLAIN : paintFrom(code);
  if (!paint) throw new Error(`paint: 칠할 수 없는 값이다 (${code})`);
  return paint;
}

function exteriorOf(code: string | null): Exterior {
  const exterior = code === null ? BARE : exteriorFrom(code);
  if (!exterior) throw new Error(`exterior: 없는 바깥 꾸밈이다 (${code})`);
  return exterior;
}

/** 장면을 정하는 모든 조건. 같으면 같은 그림이 나와야 한다. */
export interface Params {
  readonly scene: string;
  readonly seed: number;
  /** 0 이상 24 미만 */
  readonly hour: number;
  readonly weather: Weather;
  /** 멈춘 시각(초). null이면 흐른다 */
  readonly frozenAt: number | null;
  readonly view: View;
  readonly forceWebGL: boolean;
  /** auto는 이 컴퓨터의 속도를 보고 고른다. 캡처는 늘 단계를 정한다 */
  readonly quality: (typeof QUALITIES)[number];
  /** 지정한 축만 장면의 기본 초점을 대신한다 */
  readonly focus: { x?: number; y?: number; z?: number };
  /** 주인공을 세울 자리와 방향(0 오른쪽, 2 앞, 6 뒤), 동작. 앉기, 눕기, 기대기는 가장 가까운 그런 자리로 간다. 비우면 장면이 정한다 */
  readonly hero: HeroSpot | null;
  /** 캠핑카의 앞벽이 사라진 정도, 0..1. 1이면 실내에서 시작한다 */
  readonly inside: number;
  /** 함께 걷는 사람의 수. 성능 시험용 */
  readonly crowd: number;
  /** 혼자 걷는 시장의 차마다 안에 있는 사람의 수. 창에 비친다 */
  readonly lodgers: number;
  /** 혼자 걷는 시장에 서 있는 차의 수 */
  readonly camps: number;
  /** 혼자일 때 내 차에 놓인 가구. `layoutCode`로 적는다 */
  readonly layout: readonly Seat[];
  /** 혼자일 때 내 차의 칠. `paintCode`로 적는다 */
  readonly paint: Paint;
  /** 혼자일 때 내 차의 지붕 짐, 어닝, 마당, 전구. `exteriorCode`로 적는다 */
  readonly exterior: Exterior;
  /** 달리는 차 안에서 시작한다. 혼자일 때만 */
  readonly riding: boolean;
  /** 서버에 잇지 않고 혼자 걷는다 */
  readonly alone: boolean;
}

export function parseParams(search: string): Params {
  const query = new URLSearchParams(search);
  const number = (key: string): number | undefined => {
    const text = query.get(key);
    if (text === null) return undefined;
    const value = Number(text);
    if (text === '' || !Number.isFinite(value)) throw new Error(`${key}: 숫자가 아니다 (${text})`);
    return value;
  };
  const oneOf = <T extends string>(key: string, all: readonly T[], usual: T): T => {
    const text = query.get(key) ?? usual;
    const found = all.find((v) => v === text);
    if (!found) throw new Error(`${key}: ${text} 없음. 가능한 값: ${all.join(', ')}`);
    return found;
  };
  const focus: { x?: number; y?: number; z?: number } = {};
  for (const axis of ['x', 'y', 'z'] as const) {
    const value = number(axis);
    if (value !== undefined) focus[axis] = value;
  }
  const hour = number('hour') ?? 22;
  if (hour < 0 || hour >= 24) throw new Error(`hour: 0 이상 24 미만이어야 한다 (${hour})`);
  const inside = number('inside') ?? (query.has('riding') ? 1 : 0);
  if (inside < 0 || inside > 1) throw new Error(`inside: 0 이상 1 이하여야 한다 (${inside})`);
  const crowd = number('crowd') ?? 0;
  if (!Number.isInteger(crowd) || crowd < 0 || crowd > 60)
    throw new Error(`crowd: 0 이상 60 이하의 정수여야 한다 (${crowd})`);
  const lodgers = number('lodgers') ?? 0;
  if (!Number.isInteger(lodgers) || lodgers < 0 || lodgers > 4)
    throw new Error(`lodgers: 0 이상 4 이하의 정수여야 한다 (${lodgers})`);
  const camps = number('camps') ?? 1;
  if (!Number.isInteger(camps) || camps < 1 || camps > 12)
    throw new Error(`camps: 1 이상 12 이하의 정수여야 한다 (${camps})`);
  return {
    crowd,
    lodgers,
    camps,
    layout: layoutOf(query.get('layout')),
    paint: paintOf(query.get('paint')),
    exterior: exteriorOf(query.get('exterior')),
    riding: query.has('riding'),
    alone: query.has('alone') || query.has('riding'),
    scene: query.get('scene') ?? 'studio',
    seed: number('seed') ?? 1,
    hour,
    weather: oneOf('weather', WEATHERS, 'clear'),
    frozenAt: number('t') ?? null,
    view: oneOf('view', VIEWS, 'final'),
    forceWebGL: query.has('webgl2'),
    quality: oneOf('quality', QUALITIES, 'auto'),
    focus,
    hero: heroSpot(query.get('hero')),
    inside,
  };
}
