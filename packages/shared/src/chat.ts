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

/** 감정표현. 번호로 보내므로 뒤에만 붙인다. 그림은 `tools/bake/ui/emotes.bake.ts` */
export const EMOTES = ['hello', 'laugh', 'surprise', 'wonder', 'love', 'sleepy', 'hum', 'sad'] as const;

/** 서버가 가까운 사람들에게 보내는 감정표현. kind는 EMOTES의 번호 */
export interface Emoted {
  readonly from: string;
  readonly kind: number;
}

export const REPORT_REASONS = ['abuse', 'spam', 'name'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** 사람에 관한 부탁의 답. blocked는 지금 내가 그 사람의 말을 가렸는지 */
export type PersonReply =
  { readonly ok: true; readonly blocked: boolean } | { readonly ok: false; readonly reason: 'fast' | 'bad' };
