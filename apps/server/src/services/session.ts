import type { PartySaid } from '@caravan/shared';
import { INVITE, PARTY_SIZE } from '@caravan/shared';

/** 접속이 끊긴 사람을 일행에서 빼기까지, ms. 차를 치우는 때와 같다 */
export const GONE = 5 * 60_000;

/** 사람이 들어와 있는 방으로 소식을 보내는 길 */
export interface Post {
  /** 방의 번호 */
  room(): string;
  /** 이 사람에게 일행의 말을 전한다. 가렸거나 없으면 false */
  hear(id: string, speaker: string, said: PartySaid): boolean;
  /** 이 사람들의 일행이 바뀌었다 */
  changed(ids: ReadonlySet<string>): void;
}

interface Person {
  readonly id: string;
  name: string;
  /** 접속해 있는 방 */
  post: Post | undefined;
  /** 접속이 끝난 때, ms */
  left: number;
  party: Set<Person> | undefined;
}

export type Asked = 'ok' | 'bad' | 'busy' | 'full' | 'late';

/**
 * 누가 누구와 함께 다니는지. 방이 달라도 이어지므로 방 밖에 둔다. 대장은 없다: 누구나 부르고, 저마다 떠난다.
 * 메모리에만 있어 서버가 다시 켜지면 흩어진다
 */
export class Parties {
  /** 접속해 있거나 일행이 있는 사람 */
  readonly #people = new Map<string, Person>();
  /** 불린 사람 → 부른 사람 → 언제까지 */
  readonly #invites = new Map<string, Map<string, number>>();

  arrive(id: string, name: string, post: Post): void {
    const person = this.#people.get(id) ?? { id, name, post, left: 0, party: undefined };
    this.#people.set(id, person);
    Object.assign(person, { name, post });
    this.#announce(person.party ?? [person]);
  }

  /** 접속이 끝났다. 그사이 다른 방으로 들어갔으면 옛 방의 말은 듣지 않는다 */
  leave(id: string, post: Post, now: number): void {
    const person = this.#people.get(id);
    if (person?.post !== post) return;
    person.post = undefined;
    person.left = now;
    this.#invites.delete(id);
    if (person.party) this.#announce(person.party);
    else this.#people.delete(id);
  }

  /** 나 아닌 일행. 함께하게 된 차례다 */
  matesOf(
    id: string,
  ): readonly { readonly id: string; readonly name: string; readonly post?: Post | undefined }[] {
    return [...(this.#people.get(id)?.party ?? [])].filter((mate) => mate.id !== id);
  }

  /** 서로 부르면 바로 함께한다 */
  invite(from: string, to: string, now: number): Asked {
    const [host, guest] = [this.#people.get(from), this.#people.get(to)];
    if (!host || !guest || from === to || (host.party && host.party === guest.party)) return 'bad';
    if (!host.party && this.#fresh(from, to, now)) return this.accept(from, to, now);
    if (guest.party) return 'busy';
    if (host.party && host.party.size >= PARTY_SIZE) return 'full';
    const waiting = this.#invites.get(to) ?? new Map<string, number>();
    this.#invites.set(to, waiting.set(from, now + INVITE));
    return 'ok';
  }

  /** from의 부름에 응한다 */
  accept(id: string, from: string, now: number): Asked {
    const [guest, host] = [this.#people.get(id), this.#people.get(from)];
    if (!guest || !host || !this.#fresh(id, from, now)) return 'late';
    if (guest.party) return 'busy';
    if (host.party && host.party.size >= PARTY_SIZE) return 'full';
    this.#invites.delete(id);
    const party = host.party ?? new Set([host]);
    party.add(guest);
    host.party = party;
    guest.party = party;
    this.#announce(party);
    return 'ok';
  }

  decline(id: string, from: string): void {
    this.#invites.get(id)?.delete(from);
  }

  /** 떠난다. 혼자 남으면 일행이 아니다 */
  quit(id: string): boolean {
    const person = this.#people.get(id);
    const party = person?.party;
    if (!person || !party) return false;
    const before = [...party];
    party.delete(person);
    person.party = undefined;
    if (party.size < 2) for (const last of party) last.party = undefined;
    for (const one of before) if (!one.party && !one.post) this.#people.delete(one.id);
    this.#announce(before);
    return true;
  }

  /** 말한 사람과 일행 모두에게 전한다. 들은 사람들의 번호를 돌려주고, 일행이 없으면 undefined */
  tell(id: string, text: string): Set<string> | undefined {
    const speaker = this.#people.get(id);
    if (!speaker?.party) return undefined;
    const said = { name: speaker.name, text };
    const heard = [...speaker.party].filter((mate) => mate.post?.hear(mate.id, id, said));
    return new Set(heard.map((mate) => mate.id));
  }

  /** 오래전에 끊긴 사람을 뺀다. 방마다 불러도 된다 */
  tidy(now: number, after = GONE): void {
    for (const { id, post, left } of [...this.#people.values()])
      if (!post && now - left >= after) this.quit(id);
    for (const [id, waiting] of this.#invites) {
      for (const [from, until] of waiting) if (now >= until) waiting.delete(from);
      if (!waiting.size) this.#invites.delete(id);
    }
  }

  #fresh(id: string, from: string, now: number): boolean {
    return (this.#invites.get(id)?.get(from) ?? 0) > now;
  }

  #announce(people: Iterable<Person>): void {
    const all = [...people];
    const ids = new Set(all.map(({ id }) => id));
    for (const post of new Set(all.map((one) => one.post))) post?.changed(ids);
  }
}
