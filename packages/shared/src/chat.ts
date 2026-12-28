/** 채팅의 한도. 화면과 서버가 같이 쓴다 (docs/design/03-architecture.md §5.4) */
export const CHAT = {
  /** 글자 수 */
  length: 200,
  /** window 동안 할 수 있는 말의 수 */
  burst: 5,
  /** ms */
  window: 5000,
} as const;

/** 서버가 가까운 사람들에게 보내는 말. from은 접속 번호 */
export interface Said {
  readonly from: string;
  readonly text: string;
}

/** 말한 사람에게 돌아가는 답. fast: 너무 빠르다, bad: 보낼 수 없는 글 */
export type ChatReply = { readonly ok: true } | { readonly ok: false; readonly reason: 'fast' | 'bad' };
