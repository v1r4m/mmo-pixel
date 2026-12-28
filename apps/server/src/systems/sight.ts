/** 관심 영역: 누구에게 누구를 보낼지 정한다. (docs/design/03-architecture.md §5.3) */

interface Spot {
  readonly x: number;
  readonly z: number;
}

/** 격자 한 칸, m. 내 칸과 이웃 8칸이 보이므로 어느 쪽으로든 적어도 22m(CELL - SLACK)까지 보인다 */
export const CELL = 24;
/** 칸을 이만큼 벗어나야 나간 것으로 친다, m. 경계에서 서성여도 깜빡이지 않는다 */
export const SLACK = 2;

/** 한 사람의 눈 */
export class Sight<Someone extends Spot> {
  /** 서 있는 칸. 아직 둘러보지 않았으면 NaN */
  #column = Number.NaN;
  #row = Number.NaN;
  readonly #seen = new Set<Someone>();

  get seen(): ReadonlySet<Someone> {
    return this.#seen;
  }

  /** 둘러본다. 새로 보이는 사람과 더는 보이지 않는 사람을 알린다. 나 자신은 빼고 센다 */
  look(
    me: Someone,
    everyone: Iterable<Someone>,
    came: (who: Someone) => void,
    gone: (who: Someone) => void,
    /** 가까워도 보이지 않는 사람 */
    hidden: (who: Someone) => boolean = () => false,
  ): void {
    if (!this.#covers(me, 0, SLACK)) {
      this.#column = Math.floor(me.x / CELL);
      this.#row = Math.floor(me.z / CELL);
    }
    for (const who of everyone) {
      if (who === me) continue;
      const before = this.#seen.has(who);
      const now = !hidden(who) && this.#covers(who, 1, before ? SLACK : 0);
      if (now === before) continue;
      if (now) {
        this.#seen.add(who);
        came(who);
      } else {
        this.#seen.delete(who);
        gone(who);
      }
    }
  }

  /** 방을 나간 사람. 상태에서 지워지므로 따로 알리지 않아도 된다 */
  forget(who: Someone): void {
    this.#seen.delete(who);
  }

  /** 내 칸과 둘레 around칸을 slack만큼 넓힌 네모 안인가 */
  #covers({ x, z }: Spot, around: number, slack: number): boolean {
    const within = (value: number, cell: number): boolean =>
      value >= (cell - around) * CELL - slack && value < (cell + around + 1) * CELL + slack;
    return within(x, this.#column) && within(z, this.#row);
  }
}
