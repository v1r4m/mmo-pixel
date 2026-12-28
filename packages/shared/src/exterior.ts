/** 차 바깥에 두는 것: 지붕 짐, 어닝, 마당의 의자, 전구. 번호는 저장되므로 뒤에만 붙인다 */
export interface Exterior {
  /** 뒤끝부터 앞끝까지 다섯 자리의 짐. 0은 없음 */
  readonly roof: readonly [number, number, number, number, number];
  /** 어닝의 천. 0이면 접어 둔 것이다 */
  readonly awning: number;
  /** 뒤쪽 창 밑과 어닝 밑 */
  readonly yard: readonly [rear: number, shade: number];
  readonly lights: number;
}

/** 자리마다 고를 수 있는 수. 0번은 모두 '없음'이다 */
export const EXTERIOR_SIZES = { roof: 12, awning: 6, yard: 6, lights: 5 } as const;

const picksOf = ({ roof, awning, yard, lights }: Exterior): number[] => [...roof, awning, ...yard, lights];
const { roof: ROOF, awning: AWNING, yard: YARD, lights: LIGHTS } = EXTERIOR_SIZES;
/** 한 줄로 늘어놓은 차례대로의 수: 지붕 다섯, 어닝, 마당 둘, 전구 */
export const EXTERIOR_COUNTS = [ROOF, ROOF, ROOF, ROOF, ROOF, AWNING, YARD, YARD, LIGHTS] as const;

/** 한 줄로 늘어놓은 번호를 되돌린다. 없는 것이 섞였거나 수가 다르면 undefined */
function fromPicks(picks: readonly number[]): Exterior | undefined {
  const fits =
    picks.length === EXTERIOR_COUNTS.length &&
    picks.every((n, i) => Number.isInteger(n) && n >= 0 && n < (EXTERIOR_COUNTS[i] ?? 0));
  if (!fits) return undefined;
  const [a, b, c, d, e, awning, rear, shade, lights] = picks as [number, ...number[]] & number[];
  return {
    roof: [a, b, c, d, e] as unknown as Exterior['roof'],
    awning: awning as number,
    yard: [rear, shade] as unknown as Exterior['yard'],
    lights: lights as number,
  };
}

export const exteriorPicks: (exterior: Exterior) => readonly number[] = picksOf;

export function isExterior(value: unknown): value is Exterior {
  if (typeof value !== 'object' || value === null) return false;
  const { roof, awning, yard, lights } = value as Partial<Record<keyof Exterior, unknown>>;
  if (!Array.isArray(roof) || roof.length !== 5 || !Array.isArray(yard) || yard.length !== 2) return false;
  return fromPicks([...roof, awning, ...yard, lights] as number[]) !== undefined;
}

/** 상태와 주소에 싣는 한 줄 */
export const exteriorCode = (exterior: Exterior): string => picksOf(exterior).join('.');
export function exteriorFrom(code: string): Exterior | undefined {
  return /^\d+(\.\d+)*$/.test(code) ? fromPicks(code.split('.').map(Number)) : undefined;
}

const from = (code: string): Exterior => {
  const exterior = exteriorFrom(code);
  if (!exterior) throw new Error(`없는 바깥 꾸밈이다: ${code}`);
  return exterior;
};
/** 마당에 아무것도 내놓지 않은 차 */
export const BARE = from('7.2.1.3.4.1.0.0.0');
/** 새 차가 받는 바깥 꾸밈들. 이웃한 차의 지붕과 마당이 서로 다르다 */
export const FIRST_EXTERIORS: readonly Exterior[] = [
  '7.2.1.3.4.1.0.1.0',
  '1.4.9.6.7.1.0.2.1',
  '3.5.1.0.2.3.3.0.0',
  '4.8.1.0.7.2.0.4.1',
  '7.10.0.11.5.4.0.5.0',
  '2.1.4.9.0.5.4.0.1',
].map(from);
