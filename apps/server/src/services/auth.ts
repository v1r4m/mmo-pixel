import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { accounts } from '../db/schema.ts';
import { hashSecret, newRecoveryCode, newToken, tidyRecoveryCode } from './secrets.ts';

export interface Guest {
  readonly accountId: string;
  readonly token: string;
  /** 이때 한 번만 보인다. 서버에는 해시만 남는다 */
  readonly recoveryCode: string;
}

export type Entry =
  | { readonly ok: true; readonly accountId: string }
  | { readonly ok: false; readonly reason: 'unknown' | 'banned' };

export type Recovered = (Entry & { ok: false }) | { ok: true; accountId: string; token: string };

const codeHash = (code: string): string => hashSecret(tidyRecoveryCode(code) ?? '');

export async function createGuest(db: Db): Promise<Guest> {
  const [token, recoveryCode] = [newToken(), newRecoveryCode()];
  const [made] = await db
    .insert(accounts)
    .values({ tokenHash: hashSecret(token), recoveryHash: codeHash(recoveryCode) })
    .returning({ id: accounts.id });
  if (!made) throw new Error('계정이 만들어지지 않았다');
  return { accountId: made.id, token, recoveryCode };
}

export async function authenticate(db: Db, token: string): Promise<Entry> {
  const [found] = await db
    .select({ id: accounts.id, bannedAt: accounts.bannedAt })
    .from(accounts)
    .where(eq(accounts.tokenHash, hashSecret(token)));
  if (!found) return { ok: false, reason: 'unknown' };
  return found.bannedAt ? { ok: false, reason: 'banned' } : { ok: true, accountId: found.id };
}

/**
 * 복구 코드로 새 토큰을 받는다. 옛 토큰은 그 순간 못 쓴다.
 * 코드는 그대로 둔다: 바꾸면 응답을 받지 못한 사람이 계정을 영영 잃는다
 */
export async function recover(db: Db, typed: string): Promise<Recovered> {
  if (!tidyRecoveryCode(typed)) return { ok: false, reason: 'unknown' };
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: accounts.id, bannedAt: accounts.bannedAt })
      .from(accounts)
      .where(eq(accounts.recoveryHash, codeHash(typed)))
      .for('update');
    if (!found) return { ok: false, reason: 'unknown' };
    if (found.bannedAt) return { ok: false, reason: 'banned' };
    const token = newToken();
    await tx
      .update(accounts)
      .set({ tokenHash: hashSecret(token) })
      .where(eq(accounts.id, found.id));
    return { ok: true, accountId: found.id, token };
  });
}
