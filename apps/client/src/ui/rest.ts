import type { Gait, Perch, Rest } from '@caravan/shared';
import { nearest } from '@caravan/shared';
import type { Lens } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';

const WORDS: Readonly<Record<Rest, string>> = { sit: '앉기', lie: '눕기', lean: '기대기', recline: '눕기' };
/** 이만큼 서 있어야 뜬다. 지나가는 동안 깜빡이지 않고, 걷던 입력이 앉은 사람을 도로 일으키지 않는다, ms */
const STILL = 200;

interface Body {
  readonly x: number;
  readonly z: number;
  readonly gait: Gait;
}

/** 곁에 있는 다른 물건과, 그것을 눌렀을 때 하는 일. y는 단추가 뜨는 높이, m */
export interface Thing {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  go(): void;
}

/** 곁의 빈 자리나 물건 밑에 뜨는 단추. E로도 누른다 */
export class RestPrompt {
  readonly #button = document.createElement('button');
  #near: Thing | undefined;
  readonly #take: (perch: Perch) => void;
  /** 멈춰 선 때 */
  #since = Number.POSITIVE_INFINITY;
  #drawn = '';

  constructor(host: HTMLElement, take: (perch: Perch) => void) {
    this.#take = take;
    this.#button.type = 'button';
    this.#button.hidden = true;
    host.append(this.#button);
    void loadFont();
    const go = (): void => this.#near?.go();
    this.#button.addEventListener('click', () => {
      // 붙들고 있으면 Enter가 말하기 대신 이것을 누른다
      this.#button.blur();
      go();
    });
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyE') go();
    });
  }

  /** perches는 지금 고를 수 있는 자리들. thing이 있으면 그것이 먼저다. 다른 판이 열렸으면 비운다 */
  update(
    me: Body,
    others: readonly Body[],
    perches: readonly Perch[],
    lens: Lens,
    height: number,
    now: number,
    thing?: Thing,
  ): void {
    if (me.gait !== 'idle') this.#since = Number.POSITIVE_INFINITY;
    else if (this.#since > now) this.#since = now;
    const near = now - this.#since >= STILL ? (thing ?? this.#seat(nearest(perches, me, others))) : undefined;
    this.#near = near;
    this.#button.hidden = !near;
    if (!near) return;
    const px = letterScale(height) / devicePixelRatio;
    const drawn = `${near.label}/${px}`;
    if (drawn !== this.#drawn) {
      this.#drawn = drawn;
      const key = document.createElement('span');
      key.textContent = 'E';
      key.style.cssText = `margin-right:${4 * px}px;padding:0 ${3 * px}px;background:${INK.warm};color:${INK.edge}`;
      this.#button.replaceChildren(key, near.label);
      this.#button.style.cssText = `position:absolute;left:0;top:0;padding:${2 * px}px ${5 * px}px;border:${px}px solid ${INK.warm};background:${INK.plate};color:${INK.text};font:${EM * px}px/${LINE * px}px ${FAMILY};white-space:pre;cursor:pointer;user-select:none;will-change:transform`;
    }
    // 내 발보다 아래: 선 사람도 자리도 가리지 않는다
    const [x, y] = onScreen(lens, { x: near.x, y: near.y, z: Math.max(near.z, me.z) + 0.12 });
    this.#button.style.transform = `translate(${Math.round(x) / devicePixelRatio}px, ${Math.round(y) / devicePixelRatio}px) translateX(-50%)`;
  }

  #seat(perch: Perch | undefined): Thing | undefined {
    if (!perch) return undefined;
    const { rest, x, y, from, wheel } = perch;
    const low = rest === 'lie' ? 0.5 : y;
    return {
      label: wheel ? '운전석에 앉기' : WORDS[rest],
      x,
      y: low,
      z: from.z,
      go: () => this.#take(perch),
    };
  }
}
