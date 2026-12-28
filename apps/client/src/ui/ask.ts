import type { ItemReply } from '@caravan/shared';

/** 물건을 옮기지 못한 까닭 */
export const WHY = {
  short: '그만큼 남아 있지 않아요',
  far: '내 차 안에서만 할 수 있어요',
  bad: '지금은 할 수 없어요',
  room: '다른 것과 겹쳐서 놓을 수 없어요',
  path: '지나갈 길이 막혀요',
  person: '그 자리에 사람이 있어요',
  gone: '다른 사람이 먼저 가져갔어요',
  away: '상자 곁에서만 할 수 있어요',
  lost: '서버에 닿지 않아 못 옮겼어요',
} as const;

/** 답이 없거나 너무 빠를 때 다시 부탁하기까지, ms */
const AGAIN = 400;

export type Answer = (ItemReply & { ok: true }) | { readonly ok: false; readonly reason: keyof typeof WHY };

/**
 * 답을 못 들으면 이미 옮겨졌는지 알 수 없다. 같은 부탁을 patience(ms) 동안 되풀이한다.
 * 되풀이해도 결과가 같은 부탁만 맡긴다: 번호(opId)가 있거나, 자리를 정하는 것
 */
export async function insist(
  ask: () => Promise<ItemReply>,
  patience: number,
  waiting: () => void = () => {},
): Promise<Answer> {
  const end = performance.now() + patience;
  do {
    const reply = await ask().catch(() => undefined);
    if (reply?.ok) return reply;
    if (reply && reply.reason !== 'fast') return { ok: false, reason: reply.reason };
    waiting();
    await new Promise((done) => setTimeout(done, AGAIN));
  } while (performance.now() < end);
  return { ok: false, reason: 'lost' };
}
