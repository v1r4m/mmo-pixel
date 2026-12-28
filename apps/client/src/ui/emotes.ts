import { EMOTES } from '@caravan/shared';
import { texelScale } from '../engine/lens.ts';
import { EM, FAMILY, INK, LINE, letterScale } from './font.ts';

/** 아이콘 한 칸, 텍셀 */
const ICON = 16;
const NAMES: Readonly<Record<(typeof EMOTES)[number], string>> = {
  hello: '인사',
  laugh: '웃음',
  surprise: '놀람',
  wonder: '궁금',
  love: '좋아요',
  sleepy: '졸림',
  hum: '흥얼흥얼',
  sad: '슬픔',
};

/** scale은 텍셀 하나가 차지하는 화면 픽셀 */
export function emoteIcon(kind: number, scale: number): HTMLElement {
  const px = scale / devicePixelRatio;
  const icon = document.createElement('div');
  const name = EMOTES[kind];
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', name ? NAMES[name] : '');
  icon.style.cssText = `width:${ICON * px}px;height:${ICON * px}px;margin:${px}px auto;background:url(/baked/ui/emotes_a.png) ${-kind * ICON * px}px 0/${ICON * EMOTES.length * px}px ${ICON * px}px no-repeat;image-rendering:pixelated`;
  return icon;
}

/** Q로 여닫는 줄. 숫자 키나 누르기로 고르면 닫힌다 */
export class EmoteBar {
  readonly #bar = document.createElement('div');
  readonly #play: (kind: number) => void;
  #drawn = '';
  #open = false;

  constructor(host: HTMLElement, play: (kind: number) => void) {
    this.#play = play;
    this.#bar.setAttribute('role', 'toolbar');
    this.#bar.setAttribute('aria-label', '감정표현');
    host.append(this.#bar);
    this.#toggle(false);
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyQ') this.#toggle(!this.#open);
      if (!this.#open) return;
      if (e.code === 'Escape' || e.code === 'Enter') this.#toggle(false);
      const kind = Number(/^(?:Digit|Numpad)([1-8])$/.exec(e.code)?.[1]) - 1;
      if (kind >= 0) this.#choose(kind);
    });
  }

  /** 화면 크기에 맞춘다 */
  fit(height: number): void {
    const drawn = `${height}/${devicePixelRatio}`;
    if (drawn === this.#drawn) return;
    this.#drawn = drawn;
    const px = letterScale(height) / devicePixelRatio;
    const { display } = this.#bar.style;
    this.#bar.style.cssText = `position:absolute;left:50%;bottom:${24 * px}px;transform:translateX(-50%);display:flex;gap:${2 * px}px;padding:${4 * px}px;background:${INK.plate};border:${px}px solid ${INK.line};font:${EM * px}px/${LINE * px}px ${FAMILY};user-select:none`;
    this.#bar.style.display = display;
    this.#bar.replaceChildren(
      ...EMOTES.map((id, kind) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = NAMES[id];
        button.style.cssText = `padding:${2 * px}px ${4 * px}px;border:0;background:none;color:${INK.warm};font:inherit;cursor:pointer`;
        button.append(emoteIcon(kind, texelScale(height)), String(kind + 1));
        button.addEventListener('click', () => this.#choose(kind));
        return button;
      }),
    );
  }

  #choose(kind: number): void {
    this.#toggle(false);
    this.#play(kind);
  }

  #toggle(open: boolean): void {
    this.#open = open;
    this.#bar.style.display = open ? 'flex' : 'none';
  }
}
