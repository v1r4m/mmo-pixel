/** 한 사람 위에 함께 뜨는 말의 수. 넘으면 오래된 것부터 사라진다 */
const KEEP = 3;

/** 읽을 시간, ms */
export const lasting = (text: string): number => Math.min(12_000, 4000 + [...text].length * 80);

/** 글이거나, 감정표현의 번호 */
export type Line = string | number;
/** 감정표현이 떠 있는 시간, ms */
const FEELING = 3500;

/** 지금 떠 있는 말들 */
export class Speech {
  readonly #lines = new Map<string, { readonly line: Line; readonly until: number }[]>();

  hear(id: string, line: Line, now: number): void {
    const feeling = typeof line === 'number';
    // 감정표현은 하나만 뜬다
    const before = this.#fresh(id, now).filter((old) => !(feeling && typeof old.line === 'number'));
    const until = now + (feeling ? FEELING : lasting(line));
    this.#lines.set(id, [...before, { line, until }].slice(-KEEP));
  }

  /** 오래된 말부터. 없으면 빈 배열 */
  of(id: string, now: number): readonly Line[] {
    const fresh = this.#fresh(id, now);
    if (fresh.length) this.#lines.set(id, fresh);
    else this.#lines.delete(id);
    return fresh.map(({ line }) => line);
  }

  #fresh(id: string, now: number) {
    return (this.#lines.get(id) ?? []).filter(({ until }) => until > now);
  }
}
