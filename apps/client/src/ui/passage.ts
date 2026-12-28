/** 옛 풍경이 걷히는 시간, ms */
const FADE = 700;

/**
 * 길에 오르고 내릴 때 창밖을 스며들듯 바꾼다. 마지막으로 본 그림을 위에 얹었다가 걷는다.
 * 차 안은 앞뒤가 같은 그림이라 바깥만 바뀌는 것으로 보인다
 */
export class Passage {
  readonly #sheet = document.createElement('canvas');

  constructor(host: HTMLElement, before: HTMLElement) {
    this.#sheet.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0';
    host.insertBefore(this.#sheet, before);
  }

  /** 옛 화면을 그린 바로 뒤, 같은 순간에 부른다. 화면에 넘어간 뒤의 캔버스는 비어 있다 */
  fade(canvas: HTMLCanvasElement): void {
    const { width, height } = canvas;
    if (this.#sheet.width !== width || this.#sheet.height !== height)
      Object.assign(this.#sheet, { width, height });
    this.#sheet.getContext('2d')?.drawImage(canvas, 0, 0);
    this.#sheet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in-out' });
  }
}
