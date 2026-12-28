/** 이 기기의 게스트 계정. 토큰이 있으면 그대로 쓰고, 없으면 서버에서 하나 받는다 */

export interface Account {
  readonly token: string;
  /** 다른 기기로 옮길 때 쓴다. 서버에는 해시만 있어 여기서 잃으면 되찾을 수 없다 */
  readonly recoveryCode: string;
}

export type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'caravan.account';
/** 서버가 모른다고 한 계정. 서버 쪽 잘못일 수 있어 지우지 않고 옮겨 둔다 */
const LOST = 'caravan.account.lost';

function parse(text: string | null): Account | null {
  if (!text) return null;
  try {
    const { token, recoveryCode } = JSON.parse(text);
    return typeof token === 'string' && typeof recoveryCode === 'string' ? { token, recoveryCode } : null;
  } catch {
    return null;
  }
}

export async function openAccount(url: string, shelf: Shelf): Promise<Account> {
  const kept = parse(shelf.getItem(KEY));
  if (kept) return kept;
  const res = await fetch(`${url}/auth/guest`, { method: 'POST' });
  const made = res.ok ? parse(await res.text()) : null;
  if (!made) throw new Error(`계정을 받지 못했다 (${res.status})`);
  // 읽은 것만 남긴다
  shelf.setItem(KEY, JSON.stringify(made));
  return made;
}

/** 서버가 모르는 계정을 치운다. 다음에 `openAccount`가 새로 받는다 */
export function setAside(shelf: Shelf): void {
  const kept = shelf.getItem(KEY);
  if (kept) shelf.setItem(LOST, kept);
  shelf.removeItem(KEY);
}
