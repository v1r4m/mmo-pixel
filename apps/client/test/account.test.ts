import { afterEach, expect, test, vi } from 'vitest';
import type { Shelf } from '../src/net/account.ts';
import { openAccount, setAside } from '../src/net/account.ts';

function shelf(): Shelf & { all: Map<string, string> } {
  const all = new Map<string, string>();
  return {
    all,
    getItem: (key) => all.get(key) ?? null,
    setItem: (key, value) => void all.set(key, value),
    removeItem: (key) => void all.delete(key),
  };
}

let issued = 0;
const issue = (status = 201): void => {
  vi.stubGlobal('fetch', async () => {
    issued++;
    const body = { accountId: 'a', token: `t${issued}`, recoveryCode: `r${issued}` };
    return new Response(JSON.stringify(body), { status });
  });
};
afterEach(() => {
  vi.unstubAllGlobals();
  issued = 0;
});

test('계정은 한 번만 받고, 다음부터는 이 기기의 것을 쓴다', async () => {
  issue();
  const mine = shelf();
  expect(await openAccount('', mine)).toEqual({ token: 't1', recoveryCode: 'r1' });
  expect(await openAccount('', mine)).toEqual({ token: 't1', recoveryCode: 'r1' });
  expect(issued).toBe(1);
});

test('서버가 모르는 계정은 옮겨 두고 새로 받는다', async () => {
  issue();
  const mine = shelf();
  const old = await openAccount('', mine);
  setAside(mine);
  expect((await openAccount('', mine)).token).toBe('t2');
  expect([...mine.all.values()]).toContainEqual(JSON.stringify(old));
});

test('받지 못하면 아무것도 남기지 않고, 깨진 기록은 새로 받는다', async () => {
  const mine = shelf();
  issue(503);
  await expect(openAccount('', mine)).rejects.toThrow('503');
  expect(mine.all.size).toBe(0);
  mine.setItem('caravan.account', '{"token":');
  issue();
  expect((await openAccount('', mine)).token).toBe('t2');
});
