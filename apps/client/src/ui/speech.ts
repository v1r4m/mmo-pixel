/** 한 사람 위에 함께 뜨는 말의 수. 넘으면 오래된 것부터 사라진다 */
const KEEP = 3;

/** 읽을 시간, ms */
export const lasting = (text: string): number => Math.min(12_000, 4000 + [...text].length * 80);

/** 지금 떠 있는 말들 */
export class Speech {
  readonly #lines = new Map<string, { readonly text: string; readonly until: number }[]>();

  hear(id: string, text: string, now: number): void {
    this.#lines.set(id, [...this.#fresh(id, now), { text, until: now + lasting(text) }].slice(-KEEP));
  }

  /** 오래된 말부터. 없으면 빈 배열 */
  of(id: string, now: number): readonly string[] {
    const fresh = this.#fresh(id, now);
    if (fresh.length) this.#lines.set(id, fresh);
    else this.#lines.delete(id);
    return fresh.map(({ text }) => text);
  }

  #fresh(id: string, now: number) {
    return (this.#lines.get(id) ?? []).filter(({ until }) => until > now);
  }
}
