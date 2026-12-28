import type { ChatReply } from '@caravan/shared';
import { CHAT } from '@caravan/shared';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

const WHY = { fast: '조금 천천히 말해 주세요', bad: '보낼 수 없는 글이에요', lost: '말이 전해지지 않았어요' };
/** 처음에 조작을 알려 주는 시간, ms */
const HINT = 8000;

/** Enter로 여닫는 한 줄 입력. 평소에는 보이지 않는다 */
export class ChatBox {
  readonly #box = document.createElement('div');
  readonly #note = document.createElement('div');
  readonly #input = document.createElement('input');
  readonly #say: (text: string, party: boolean) => Promise<ChatReply>;
  /** 일행이 있는지와, 지금 쓰는 말이 일행에게 가는지 */
  #partied = false;
  #toParty = false;
  #height = 0;
  #ratio = 0;
  #hint: ReturnType<typeof setTimeout>;
  /** 다른 알림이 없는 동안 떠 있는 글 */
  #steady = '';

  constructor(host: HTMLElement, say: (text: string, party: boolean) => Promise<ChatReply>) {
    this.#say = say;
    this.#input.type = 'text';
    this.#input.maxLength = CHAT.length;
    this.#input.autocomplete = 'off';
    this.#input.spellcheck = false;
    this.#note.setAttribute('role', 'status');
    this.#box.append(this.#note, this.#input);
    host.append(this.#box);
    void loadFont();
    this.#show(false, 'Enter 말하기   Q 감정표현   B 가방   P 사진');
    this.#hint = setTimeout(() => this.#show(this.#open, ''), HINT);
    addEventListener('keydown', this.#key);
    // 다른 곳을 눌러 떠나도 닫는다
    this.#input.addEventListener('blur', () => {
      this.#note.textContent = this.#steady;
      this.#input.style.opacity = '0';
    });
  }

  get #open(): boolean {
    return document.activeElement === this.#input;
  }

  /** 화면 크기에 글자를 맞춘다 */
  fit(height: number): void {
    if (height === this.#height && devicePixelRatio === this.#ratio) return;
    this.#height = height;
    this.#ratio = devicePixelRatio;
    const px = letterScale(height) / devicePixelRatio;
    this.#box.style.cssText = `position:absolute;left:50%;bottom:${24 * px}px;width:${240 * px}px;margin-left:${-120 * px}px;font:${EM * px}px/${LINE * px}px ${FAMILY};color:${INK.text};text-align:center;pointer-events:none`;
    this.#note.style.cssText = `white-space:pre;min-height:${LINE * px}px;margin-bottom:${4 * px}px;text-shadow:${outlined(px)}`;
    const shown = this.#input.style.opacity;
    this.#input.style.cssText = `box-sizing:border-box;width:100%;padding:${4 * px}px ${6 * px}px;border:${px}px solid ${INK.warm};border-radius:0;outline:0;background:${INK.plate};color:inherit;font:inherit;caret-color:${INK.warm}`;
    this.#input.style.opacity = shown;
  }

  readonly #key = (e: KeyboardEvent): void => {
    // 한글을 조합하는 중의 Enter는 글자를 맺는 것이지 보내는 것이 아니다
    if (e.isComposing || e.repeat || e.target instanceof HTMLButtonElement) return;
    if (e.code === 'Escape' && this.#open) this.#show(false, '');
    if (e.code === 'Tab' && this.#open && this.#partied) {
      e.preventDefault();
      this.#toParty = !this.#toParty;
      this.#show(true, '');
    }
    // 감정표현 줄이 같은 자리에 뜬다
    if (e.code === 'KeyQ' && !this.#open) this.#show(false, '');
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    e.preventDefault();
    if (!this.#open) {
      // 쓰는 도중에 일행이 흩어져도 그 말이 모두에게 새지 않게, 새로 열 때만 바꾼다
      this.#toParty &&= this.#partied;
      this.#show(true, '');
      return;
    }
    const text = this.#input.value.trim();
    this.#input.value = '';
    this.#show(false, '');
    if (text) void this.#send(text, this.#toParty);
  };

  async #send(text: string, party: boolean): Promise<void> {
    const reply = await this.#say(text, party).catch(() => ({ ok: false, reason: 'lost' }) as const);
    if (reply.ok) return;
    // 그 사이에 새로 쓰기 시작했으면 덮지 않는다
    if (!this.#input.value) this.#input.value = text;
    this.#show(true, WHY[reply.reason]);
  }

  /** 일행이 있으면 Tab으로 일행에게만 말할 수 있다 */
  gather(partied: boolean): void {
    if (partied === this.#partied) return;
    this.#partied = partied;
    if (this.#open) this.#show(true, '');
  }

  /** 바뀔 때까지 알린다. 비우면 거둔다 */
  keep(note: string): void {
    if (note === this.#steady) return;
    this.#steady = note;
    this.#show(this.#open, '');
  }

  /** 잠깐 알린다 */
  tell(note: string): void {
    this.#show(this.#open, note);
    this.#hint = setTimeout(() => this.#show(this.#open, ''), 3000);
  }

  #show(open: boolean, note: string): void {
    clearTimeout(this.#hint);
    const toward = this.#toParty ? '일행에게만   Tab 가까운 사람에게' : '가까운 사람에게   Tab 일행에게만';
    const usual = open && (this.#partied || this.#toParty) ? toward : '';
    this.#note.textContent = note || this.#steady || usual;
    this.#input.setAttribute('aria-label', this.#toParty ? '일행에게 말하기' : '가까운 사람에게 말하기');
    this.#input.style.opacity = open ? '1' : '0';
    if (open) this.#input.focus();
    else this.#input.blur();
  }
}
