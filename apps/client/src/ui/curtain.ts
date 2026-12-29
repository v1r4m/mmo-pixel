import { loadFont } from './font.ts';

/** 다 준비된 뒤 걷히는 시간, ms */
const FADE = 500;
/** 장면을 읽는 몫. 나머지는 셰이더를 만드는 몫이다 */
const READ = 0.15;

/** 준비하는 동안의 가림막. 스크립트가 오기 전부터 보이도록 `index.html`에 적혀 있다 */
export class Curtain {
  readonly #root = document.querySelector<HTMLElement>('#curtain');
  readonly #bar = document.querySelector<HTMLProgressElement>('#curtain progress');

  constructor() {
    void loadFont();
  }

  /** 장면을 다 읽은 뒤, 셰이더가 만들어진 정도 0..1 */
  progress(done: number): void {
    if (this.#bar) this.#bar.value = Math.max(this.#bar.value, READ + (1 - READ) * done);
  }

  /** 걷는다. 멈춘 그림을 찍을 때는 바로 치운다 */
  lift(now: boolean): void {
    const root = this.#root;
    if (!root) return;
    if (now) {
      root.remove();
      return;
    }
    root.style.pointerEvents = 'none';
    root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' }).finished.then(
      () => root.remove(),
      () => root.remove(),
    );
  }
}
