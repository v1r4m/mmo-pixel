import type { Invited, Mate, PartyReply, PartySaid } from '@caravan/shared';
import { INVITE } from '@caravan/shared';
import { signal } from '@preact/signals';
import type { ZoneLink } from '../net/zone.ts';
import { lasting } from './speech.ts';

/** 한꺼번에 띄우는 줄의 수 */
const KEEP = 5;
/** 일행의 말은 머리 위가 아니라 판에 뜨므로 조금 더 둔다, ms */
const LONGER = 4000;

const WHY = {
  bad: '지금은 할 수 없어요',
  fast: '잠시 뒤에 다시 해 주세요',
  busy: '이미 일행이 있어요',
  full: '그 일행은 자리가 없어요',
  late: '부른 지 오래되었어요',
} as const;

/** 이름이 비면 알리는 글이다 */
export interface Row {
  readonly name: string;
  readonly text: string;
  readonly until: number;
}

type Link = Pick<ZoneLink, 'answer' | 'part'>;
type Follow = (name: string) => Promise<PartyReply>;

/** 일행 판의 속: 명단, 나를 부른 사람, 일행의 말 */
export class PartyModel {
  readonly mates = signal<readonly Mate[]>([]);
  readonly rows = signal<readonly Row[]>([]);
  readonly invites = signal<readonly (Invited & { readonly until: number })[]>([]);
  /** 다른 채널로 옮기는 중 */
  readonly going = signal(false);
  readonly #link: () => Link;
  readonly #follow: Follow;

  constructor(link: () => Link, follow: Follow) {
    this.#link = link;
    this.#follow = follow;
  }

  /** 화면을 그릴 때마다 부른다. mates는 바뀌지 않는 동안 같은 배열이다 */
  update(mates: readonly Mate[], now: number): void {
    const before = this.mates.value;
    if (mates !== before) {
      this.mates.value = mates;
      const has = (list: readonly Mate[], { name }: Mate): boolean => list.some((one) => one.name === name);
      for (const mate of mates) if (!has(before, mate)) this.#add('', `${mate.name}님과 함께 다녀요`, now);
      if (!mates.length && before.length) this.#add('', '일행이 흩어졌어요', now);
      else
        for (const mate of before)
          if (!has(mates, mate)) this.#add('', `${mate.name}님이 일행을 떠났어요`, now);
      if (mates.length) this.invites.value = [];
    }
    if (this.rows.value.some(({ until }) => until <= now))
      this.rows.value = this.rows.value.filter(({ until }) => until > now);
    if (this.invites.value.some(({ until }) => until <= now))
      this.invites.value = this.invites.value.filter(({ until }) => until > now);
  }

  hear({ name, text }: PartySaid, now: number): void {
    this.#add(name, text, now);
  }

  invited({ from, name }: Invited, now: number): void {
    const others = this.invites.value.filter((one) => one.name !== name);
    this.invites.value = [...others, { from, name, until: now + INVITE }];
  }

  async answer(from: string, yes: boolean, now: number): Promise<void> {
    this.invites.value = this.invites.value.filter((one) => one.from !== from);
    this.#explain(await this.#ask(this.#link().answer(from, yes)), now);
  }

  async part(now: number): Promise<void> {
    this.#explain(await this.#ask(this.#link().part()), now);
  }

  /** 다른 채널에 있는 일행에게 간다 */
  async go(name: string): Promise<void> {
    if (this.going.value) return;
    this.going.value = true;
    const reply = await this.#follow(name);
    this.going.value = false;
    const now = performance.now();
    if (reply.ok) this.#add('', `${name}님이 있는 채널로 옮겼어요`, now);
    else if (reply.reason === 'full') this.#add('', '그 채널은 꽉 찼어요. 조금 뒤에 다시 해 주세요', now);
    else this.#explain(reply, now);
  }

  #ask(asked: Promise<PartyReply>): Promise<PartyReply> {
    return asked.catch(() => ({ ok: false, reason: 'bad' }) as const);
  }

  #explain(reply: PartyReply, now: number): void {
    if (!reply.ok) this.#add('', WHY[reply.reason], now);
  }

  #add(name: string, text: string, now: number): void {
    this.rows.value = [...this.rows.value, { name, text, until: now + lasting(text) + LONGER }].slice(-KEEP);
  }
}
