import type { SeatTicket } from './party.ts';

/** 길을 달리는 방의 이름. 지역의 이름과 겹치지 않는다 */
export const ROAD_ROOM = 'road';
/** 한 차에 타고 떠날 수 있는 사람 */
export const VAN_SIZE = 8;
/** 함께 탄 사람의 대답을 기다리는 시간, ms. 지나면 떠난다. 싫으면 그사이 내린다 */
export const BOARDING = 10_000;
/** 길 위에 있는 시간, ms. 주인은 언제든 건너뛴다 */
export const TRIP = 75_000;
/** 옮겨 간 방에서 이어야 하는 접속을 끊는 닫기 번호. `TAKEN`과 달리 다시 이으면 된다 */
export const MOVED = 4410;

/** 차가 곧 떠난다는 말 */
export interface Departing {
  /** 가는 지역 */
  readonly to: string;
  /** 차 주인의 이름 */
  readonly driver: string;
  /** 떠나기까지, ms */
  readonly left: number;
}

/** 길 위에 있다는 말 */
export interface Trip {
  readonly to: string;
  /** 도착까지, ms */
  readonly left: number;
}

/** far: 내 차 안이 아니다 */
export type TravelReply =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'bad' | 'fast' | 'far' };

/** 들어가려던 곳이 아니라 다른 곳에 있는 사람이다. 그 지역으로 가거나, 잡아 둔 자리로 간다 */
export type Elsewhere = { readonly zone: string } | { readonly seat: SeatTicket };
const ELSEWHERE = 'elsewhere ';
/** 거절하는 글에 실어 보낸다 */
export const elsewhereCode = (where: Elsewhere): string => ELSEWHERE + JSON.stringify(where);
export function elsewhereFrom(message: string): Elsewhere | undefined {
  if (!message.startsWith(ELSEWHERE)) return undefined;
  try {
    return JSON.parse(message.slice(ELSEWHERE.length));
  } catch {
    return undefined;
  }
}
