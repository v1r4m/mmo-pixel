/** 정해진 수의 자리를 열쇠마다 하나씩 빌려준다. 돌려받은 자리는 모자랄 때까지 내용을 남겨 둔다 */
export class Slots<Key> {
  /** 앞쪽일수록 오래전에 돌려받은 것 */
  readonly #held = new Map<Key, { readonly index: number; users: number }>();
  readonly #free: number[];

  /** first부터 count개 */
  constructor(first: number, count: number) {
    this.#free = Array.from({ length: count }, (_, i) => first + count - 1 - i);
  }

  /** fresh면 내용을 새로 채워야 한다. 모두 쓰는 중이면 없다 */
  take(key: Key): { readonly index: number; readonly fresh: boolean } | undefined {
    const kept = this.#held.get(key);
    if (kept) {
      kept.users++;
      return { index: kept.index, fresh: false };
    }
    const index = this.#free.pop() ?? this.#evict();
    if (index === undefined) return undefined;
    this.#held.set(key, { index, users: 1 });
    return { index, fresh: true };
  }

  give(key: Key): void {
    const kept = this.#held.get(key);
    if (!kept || --kept.users > 0) return;
    this.#held.delete(key);
    this.#held.set(key, kept);
  }

  #evict(): number | undefined {
    for (const [key, { index, users }] of this.#held)
      if (users === 0) {
        this.#held.delete(key);
        return index;
      }
    return undefined;
  }
}
