import type { Access, CamperReply } from '@caravan/shared';
import { ACCESS } from '@caravan/shared';
import { signal } from '@preact/signals';
import { render } from 'preact';
import type { Lens } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import type { Doorway } from '../net/zone.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';

/** 문에서 이만큼 안에 서면 뜬다, m */
const NEAR = 1.3;
/** 고를 수 있는 것. '일행'은 일행이 생길 때 넣는다(ROADMAP M3-7) */
const CHOICES: readonly (readonly [Access, string])[] = [
  ['solo', '나만'],
  ['anyone', '누구나'],
];
const css = (size: number): string => `${size}px`;

/** 내 차 안의 문 옆에 뜨는 작은 판: 누가 들어올 수 있는지 고른다. F로도 바꾼다 */
export class DoorPanel {
  readonly #root = document.createElement('div');
  readonly #allow: (to: Access) => Promise<CamperReply>;
  readonly #shown = signal(false);
  readonly #access = signal<Access>('solo');
  readonly #note = signal('');
  readonly #px = signal(2);
  #asking = false;

  constructor(host: HTMLElement, allow: (to: Access) => Promise<CamperReply>) {
    this.#allow = allow;
    this.#root.style.cssText = 'position:absolute;left:0;top:0';
    host.append(this.#root);
    void loadFont();
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyF' && this.#shown.value)
        void this.#choose(this.#access.value === 'anyone' ? 'solo' : 'anyone');
    });
    const Panel = () => {
      if (!this.#shown.value) return null;
      const px = this.#px.value;
      return (
        <fieldset
          aria-label="내 차에 들어올 수 있는 사람"
          style={{
            position: 'absolute',
            margin: 0,
            transform: 'translateX(-50%)',
            width: 'max-content',
            padding: css(4 * px),
            background: INK.plate,
            border: `${css(px)} solid ${INK.line}`,
            color: INK.text,
            font: `${css(EM * px)}/${css(LINE * px)} ${FAMILY}`,
            textAlign: 'center',
            whiteSpace: 'pre',
            userSelect: 'none',
          }}
        >
          <style>{`.door{cursor:pointer;outline:0}.door:hover,.door:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
          <div role="status">{this.#note.value || '들어올 수 있는 사람   F 바꾸기'}</div>
          <div style={{ display: 'flex', gap: css(3 * px), marginTop: css(3 * px) }}>
            {CHOICES.map(([to, label]) => {
              const on = to === this.#access.value;
              return (
                <button
                  key={to}
                  type="button"
                  class="door"
                  aria-pressed={on}
                  onClick={(e) => {
                    void this.#choose(to);
                    // 붙들고 있으면 Enter가 말하기 대신 이것을 누른다
                    if (e.detail > 0) e.currentTarget.blur();
                  }}
                  style={{
                    flex: 1,
                    padding: `${css(px)} ${css(6 * px)}`,
                    border: 0,
                    background: on ? INK.warm : INK.line,
                    color: on ? INK.edge : INK.text,
                    font: 'inherit',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
      );
    };
    render(<Panel />, this.#root);
  }

  /** mine은 내 차의 문. 내 차 안의 문 곁에서만 뜬다 */
  update(
    me: { readonly x: number; readonly within: number; readonly home: string },
    mine: Doorway | undefined,
    lens: Lens,
    height: number,
  ): void {
    const here = mine !== undefined && me.home === mine.key && me.within > 0.95 && !mine.parked;
    this.#shown.value = here && Math.abs(me.x - mine.x) < NEAR;
    if (!mine || !this.#shown.value) {
      this.#note.value = '';
      return;
    }
    this.#access.value = ACCESS[mine.access] === 'anyone' ? 'anyone' : 'solo';
    this.#px.value = letterScale(height) / devicePixelRatio;
    // 문턱 아래: 안에 선 사람을 가리지 않는다
    const [x, y] = onScreen(lens, { x: mine.x, y: -0.12, z: 0 });
    this.#root.style.transform = `translate(${Math.round(x) / devicePixelRatio}px, ${Math.round(y) / devicePixelRatio}px)`;
  }

  async #choose(to: Access): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    const reply = await this.#allow(to).catch((): CamperReply => ({ ok: false, reason: 'bad' }));
    this.#asking = false;
    this.#note.value = reply.ok
      ? ''
      : reply.reason === 'fast'
        ? '잠시 뒤에 다시 해 주세요'
        : '지금은 할 수 없어요';
  }
}
