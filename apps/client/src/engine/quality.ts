/** 품질 3단계. (docs/design/03-architecture.md §4) */
export const TIERS = ['high', 'mid', 'low'] as const;
export type Tier = (typeof TIERS)[number];

export interface Quality {
  /** 거울의 해상도. 0이면 하늘만 비친다 */
  readonly mirror: number;
  readonly rays: boolean;
  /** 1텍셀을 1픽셀로 그린 뒤 정수배로 늘린다 */
  readonly tiny: boolean;
  /** 달과 등의 그림자를 한 프레임씩 번갈아 그린다 */
  readonly shareShadows: boolean;
}

export const QUALITY: Record<Tier, Quality> = {
  high: { mirror: 0.5, rays: true, tiny: false, shareShadows: false },
  mid: { mirror: 0.25, rays: false, tiny: false, shareShadows: true },
  low: { mirror: 0, rays: false, tiny: true, shareShadows: true },
};

/** 이보다 느린 프레임이 보통이면 한 단계 낮춘다, ms. 60Hz 화면의 한 프레임은 16.7 */
const SLOW = 21;
const WINDOW = 90;
/** 바꾼 직후에는 셰이더를 만드느라 느리다 */
const SETTLE = 45;

/** 프레임 간격을 보고 단계를 낮춘다. 다시 올리지 않는다: 오르내리면 그림이 깜빡인다 */
export class TierPicker {
  tier: Tier = 'high';
  #skip = SETTLE;
  readonly #recent: number[] = [];

  /** @returns 단계가 바뀌었으면 true */
  push(ms: number): boolean {
    // 가려진 창에서 돌아온 간격은 성능이 아니다
    if (this.tier === 'low' || ms > 250) return false;
    if (this.#skip > 0) {
      this.#skip--;
      return false;
    }
    this.#recent.push(ms);
    if (this.#recent.length < WINDOW) return false;
    const median = this.#recent.sort((a, b) => a - b)[WINDOW / 2] ?? 0;
    this.#recent.length = 0;
    if (median <= SLOW) return false;
    this.tier = this.tier === 'high' ? 'mid' : 'low';
    this.#skip = SETTLE;
    return true;
  }
}
