/** 함께 다니는 사람들. 나를 넣어 이만큼까지 */
export const PARTY_SIZE = 4;

/** here: 같은 채널, away: 다른 채널, off: 접속이 끊겼다 */
export const MATE_STATES = ['here', 'away', 'off'] as const;

/** 나 아닌 일행 한 사람 */
export interface Mate {
  readonly where: (typeof MATE_STATES)[number];
  /** 접속 번호. 같은 채널에 있을 때만 있고, 아니면 빈 글 */
  readonly id: string;
  readonly name: string;
}

/** 상태에 싣는 한 줄 */
export const partyCode = (mates: readonly Mate[]): string =>
  mates.map(({ where, id, name }) => `${where}\t${id}\t${name}`).join('\n');
export function partyFrom(code: string): Mate[] {
  return code.split('\n').flatMap((line) => {
    const [state, id, name] = line.split('\t');
    const where = MATE_STATES.find((one) => one === state);
    return where && id !== undefined && name ? [{ where, id, name }] : [];
  });
}

/** 함께 다니자는 말. from은 부른 사람의 접속 번호 */
export interface Invited {
  readonly from: string;
  readonly name: string;
}
/** 부른 것이 살아 있는 시간, ms */
export const INVITE = 60_000;

/** 일행에게만 전하는 말. 다른 채널에 있어도 닿는다 */
export interface PartySaid {
  readonly name: string;
  readonly text: string;
}

/** 일행에 관한 부탁의 답. busy: 그 사람은 이미 일행이 있다, full: 자리가 없다, late: 부른 지 오래되었다 */
export type PartyReply =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'bad' | 'fast' | 'busy' | 'full' | 'late' };

/** 서버가 다른 채널에 잡아 둔 자리. SDK의 예약과 같은 모양이다 */
export interface SeatTicket {
  readonly name: string;
  readonly roomId: string;
  readonly sessionId: string;
  readonly processId?: string;
  readonly publicAddress?: string;
}

/** 다른 채널의 일행에게 가겠다는 부탁의 답. full: 그 채널에 자리가 없다 */
export type FollowReply =
  { readonly ok: true; readonly seat: SeatTicket } | (PartyReply & { readonly ok: false });
