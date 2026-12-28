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

/** 곁의 빈 자리 밑에 뜨는 단추. E로도 누른다 */
export class RestPrompt {
  readonly #button = document.createElement('button');
  #near: Perch | undefined;
  /** 멈춰 선 때 */
  #since = Number.POSITIVE_INFINITY;
  #drawn = '';

  constructor(host: HTMLElement, take: (perch: Perch) => void) {
    this.#button.type = 'button';
    this.#button.hidden = true;
    host.append(this.#button);
    void loadFont();
    const go = (): void => {
      if (this.#near) take(this.#near);
    };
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

  /** perches는 지금 고를 수 있는 자리들. 다른 판이 열렸으면 비운다 */
  update(
    me: Body,
    others: readonly Body[],
    perches: readonly Perch[],
    lens: Lens,
    height: number,
    now: number,
  ): void {
    if (me.gait !== 'idle') this.#since = Number.POSITIVE_INFINITY;
    else if (this.#since > now) this.#since = now;
    const near = now - this.#since >= STILL ? nearest(perches, me, others) : undefined;
    this.#near = near;
    this.#button.hidden = !near;
    if (!near) return;
    const px = letterScale(height) / devicePixelRatio;
    const drawn = `${near.rest}/${px}`;
    if (drawn !== this.#drawn) {
      this.#drawn = drawn;
      this.#button.textContent = `E ${WORDS[near.rest]}`;
      this.#button.style.cssText = `position:absolute;left:0;top:0;padding:${2 * px}px ${5 * px}px;border:${px}px solid ${INK.line};background:${INK.plate};color:${INK.warm};font:${EM * px}px/${LINE * px}px ${FAMILY};white-space:pre;cursor:pointer;user-select:none;will-change:transform`;
    }
    // 내 발보다 아래: 선 사람도 자리도 가리지 않는다
    const z = Math.max(near.from.z, me.z) + 0.12;
    const [x, y] = onScreen(lens, { x: near.x, y: near.rest === 'lie' ? 0.5 : near.y, z });
    this.#button.style.transform = `translate(${Math.round(x) / devicePixelRatio}px, ${Math.round(y) / devicePixelRatio}px) translateX(-50%)`;
  }
}
