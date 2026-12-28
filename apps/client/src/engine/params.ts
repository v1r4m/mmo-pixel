import { TIERS } from './quality.ts';

export const VIEWS = ['final', 'albedo', 'normal', 'light'] as const;
export type View = (typeof VIEWS)[number];

export const QUALITIES = ['auto', ...TIERS] as const;

export const WEATHERS = ['clear', 'rain', 'fog', 'dust'] as const;
export type Weather = (typeof WEATHERS)[number];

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
  /** 캠핑카의 앞벽이 사라진 정도, 0..1. 1이면 실내에서 시작한다 */
  readonly inside: number;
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
  const inside = number('inside') ?? 0;
  if (inside < 0 || inside > 1) throw new Error(`inside: 0 이상 1 이하여야 한다 (${inside})`);
  return {
    scene: query.get('scene') ?? 'studio',
    seed: number('seed') ?? 1,
    hour,
    weather: oneOf('weather', WEATHERS, 'clear'),
    frozenAt: number('t') ?? null,
    view: oneOf('view', VIEWS, 'final'),
    forceWebGL: query.has('webgl2'),
    quality: oneOf('quality', QUALITIES, 'auto'),
    focus,
    inside,
  };
}
