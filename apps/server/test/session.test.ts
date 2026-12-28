import type { PartySaid } from '@caravan/shared';
import { INVITE, PARTY_SIZE, partyCode, partyFrom } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Post } from '../src/services/session.ts';
import { GONE, Parties } from '../src/services/session.ts';

class Room implements Post {
  room = () => '';
  readonly heard: [string, PartySaid][] = [];
  news: string[] = [];
  deaf = '';
  hear(id: string, _speaker: string, said: PartySaid): boolean {
    if (id === this.deaf) return false;
    this.heard.push([id, said]);
    return true;
  }
  changed(ids: ReadonlySet<string>): void {
    this.news.push([...ids].sort().join(''));
  }
}

/** a, b는 한 방에, c, d, e는 다른 방에 있다 */
function made() {
  const parties = new Parties();
  const [near, far] = [new Room(), new Room()];
  for (const id of 'ab') parties.arrive(id, id.toUpperCase(), near);
  for (const id of 'cde') parties.arrive(id, id.toUpperCase(), far);
  near.news = [];
  far.news = [];
  const mates = (id: string) =>
    parties
      .matesOf(id)
      .map((mate) => mate.id)
      .join('');
  const join = (from: string, to: string) => {
    expect(parties.invite(from, to, 0)).toBe('ok');
    return parties.accept(to, from, 1);
  };
  return { parties, near, far, mates, join };
}

test('불러야 들어오고, 넷까지다. 이미 일행이 있는 사람은 부를 수 없다', () => {
  const { parties, mates, join } = made();
  expect(parties.accept('b', 'a', 0)).toBe('late');
  expect(parties.invite('a', 'a', 0)).toBe('bad');
  expect(parties.invite('a', '없는 사람', 0)).toBe('bad');
  expect(join('a', 'b')).toBe('ok');
  expect(parties.invite('a', 'b', 0)).toBe('bad');
  expect(parties.invite('c', 'b', 0)).toBe('busy');
  // 누구나 부를 수 있다. 마지막 자리는 먼저 응한 사람의 것이다
  expect(join('b', 'c')).toBe('ok');
  expect(parties.invite('a', 'd', 0)).toBe('ok');
  expect(parties.invite('c', 'e', 0)).toBe('ok');
  expect(parties.accept('e', 'c', 1)).toBe('ok');
  expect(parties.accept('d', 'a', 1)).toBe('full');
  expect(mates('a')).toBe('bce');
  expect(mates('a').length + 1).toBe(PARTY_SIZE);
  expect(parties.invite('a', 'd', 0)).toBe('full');
});

test('부름은 1분 뒤에 사라지고, 거절하면 없어지고, 서로 부르면 바로 함께한다', () => {
  const { parties, mates } = made();
  parties.invite('a', 'b', 0);
  expect(parties.accept('b', 'a', INVITE)).toBe('late');
  parties.invite('a', 'b', 0);
  parties.decline('b', 'a');
  expect(parties.accept('b', 'a', 1)).toBe('late');
  parties.invite('a', 'b', 0);
  expect(parties.invite('b', 'a', 1)).toBe('ok');
  expect([mates('a'), mates('b')]).toEqual(['b', 'a']);
});

test('일행의 말은 다른 방에도 닿고, 가린 사람과 남에게는 가지 않는다', () => {
  const { parties, near, far, join } = made();
  expect(parties.tell('a', '아무도 없나요')).toBeUndefined();
  join('a', 'c');
  join('a', 'd');
  far.deaf = 'd';
  expect(parties.tell('a', '안녕')).toEqual(new Set(['a', 'c']));
  expect(near.heard).toEqual([['a', { name: 'A', text: '안녕' }]]);
  expect(far.heard).toEqual([['c', { name: 'A', text: '안녕' }]]);
});

test('떠나면 두 방이 모두 알고, 혼자 남으면 일행이 아니다', () => {
  const { parties, near, far, mates, join } = made();
  join('a', 'c');
  expect([near.news.at(-1), far.news.at(-1)]).toEqual(['ac', 'ac']);
  expect(parties.quit('c')).toBe(true);
  expect(parties.quit('c')).toBe(false);
  expect([mates('a'), mates('c')]).toEqual(['', '']);
  expect(join('b', 'a')).toBe('ok');
});

test('방을 옮기거나 다시 들어와도 일행이고, 오래 끊긴 사람은 빠진다', () => {
  const { parties, near, far, mates, join } = made();
  join('a', 'b');
  join('a', 'c');
  // 새 방에 먼저 들어온 뒤에야 옛 방이 내보낸다
  parties.arrive('b', 'B', far);
  parties.leave('b', near, 10);
  expect(parties.matesOf('a').find(({ id }) => id === 'b')?.post).toBe(far);
  parties.leave('b', far, 10);
  parties.tidy(9 + GONE);
  expect(mates('a')).toBe('bc');
  parties.arrive('b', 'B', near);
  parties.tidy(10 + GONE);
  expect(mates('a')).toBe('bc');
  parties.leave('b', near, 20);
  parties.tidy(20 + GONE);
  expect(mates('a')).toBe('c');
  parties.arrive('b', 'B', near);
  expect(mates('b')).toBe('');
});

test('상태에 싣는 글은 그대로 되돌아온다', () => {
  const mates = [
    { where: 'here', id: 'x1', name: '졸린 까마귀' },
    { where: 'away', id: '', name: '떠도는 고양이' },
  ] as const;
  expect(partyFrom(partyCode(mates))).toEqual(mates);
  expect(partyFrom('')).toEqual([]);
});
