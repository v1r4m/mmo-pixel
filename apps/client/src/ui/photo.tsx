import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';
import type { PhotoModel } from './photoModel.ts';
import { CLOSEST, POSES, photoName } from './photoModel.ts';

const css = (size: number): string => `${size}px`;
/** 구도를 옮기는 키는 걷기와 같다. 이것만 다른 곳에도 들린다 */
const MOVES = /^(?:Key[WASD]|Arrow\w+|Shift\w+)$/;
/** 알림이 떠 있는 시간, ms */
const NOTE = 2500;

/** P로 여닫는 사진 모드. 켜져 있는 동안 다른 판과 단축키는 쉰다 */
export class PhotoPanel {
  readonly #root = document.createElement('div');
  readonly #model: PhotoModel;
  readonly #others: HTMLElement;
  readonly #ready: () => boolean;
  readonly #px = signal(2);
  readonly #bare = signal(false);
  readonly #note = signal('');
  #hush: ReturnType<typeof setTimeout> | undefined;
  /** 다음 그림을 파일로 남긴다 */
  #due = false;
  #scale = 3;

  /**
   * @param others 다른 판이 모두 들어 있는 겹
   * @param ready 지금 켜도 되는지
   */
  constructor(host: HTMLElement, others: HTMLElement, model: PhotoModel, ready: () => boolean) {
    this.#model = model;
    this.#others = others;
    this.#ready = ready;
    host.append(this.#root);
    void loadFont();
    // 다른 판보다 먼저 듣고, 켜져 있으면 넘기지 않는다
    addEventListener('keydown', this.#key, true);
    render(<this.View />, this.#root);
  }

  #toggle(on: boolean): void {
    if (on && !this.#ready()) return;
    if (on && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.#model.toggle(on);
    this.#others.style.display = on ? 'none' : 'contents';
    this.#bare.value = false;
    this.#note.value = '';
    this.#due = false;
  }

  readonly #key = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    const model = this.#model;
    if (!model.on.value) {
      if (e.code !== 'KeyP' || e.repeat || !this.#ready()) return;
      this.#toggle(true);
      e.stopImmediatePropagation();
      return;
    }
    if (MOVES.test(e.code)) return;
    e.stopImmediatePropagation();
    // 고른 단추는 그 단추의 일을 한다
    if (/^(?:Space|Enter|Tab)$/.test(e.code) && e.target instanceof HTMLButtonElement) return;
    const act: Readonly<Record<string, () => void>> = {
      KeyP: () => this.#toggle(false),
      Escape: () => this.#toggle(false),
      Space: () => this.#shoot(),
      Enter: () => this.#shoot(),
      KeyH: () => {
        this.#bare.value = !this.#bare.value;
      },
      KeyC: () => model.reset(),
      KeyR: () => model.strike(1),
      KeyQ: () => model.turn(1),
      KeyE: () => model.turn(-1),
      Equal: () => model.closer(1),
      NumpadAdd: () => model.closer(1),
      Minus: () => model.closer(-1),
      NumpadSubtract: () => model.closer(-1),
    };
    const mine = act[e.code];
    if (!mine) return;
    e.preventDefault();
    if (!e.repeat) mine();
  };

  #shoot(): void {
    this.#due = true;
  }

  /** 그림을 그린 바로 뒤, 같은 순간에 부른다. 화면에 넘어간 뒤의 캔버스는 비어 있다 */
  update(canvas: HTMLCanvasElement, scale: number, height: number): void {
    this.#px.value = letterScale(height) / devicePixelRatio;
    this.#scale = scale;
    if (!this.#due) return;
    this.#due = false;
    canvas.toBlob((blob) => {
      if (!blob) {
        this.#tell('사진을 남기지 못했어요');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = photoName(new Date());
      link.click();
      // 바로 거두면 아직 받지 못한 브라우저가 있다
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      this.#tell('찰칵! 내려받는 곳에 남겼어요');
    }, 'image/png');
  }

  #tell(note: string): void {
    clearTimeout(this.#hush);
    this.#note.value = note;
    this.#hush = setTimeout(() => {
      this.#note.value = '';
    }, NOTE);
  }

  readonly View = () => {
    const model = this.#model;
    if (!model.on.value) return null;
    const px = this.#px.value;
    const fixed = model.resting.value;
    const zoom = model.zoom.value;
    const button = (label: string, act: () => void, more: { title?: string; off?: boolean } = {}) => (
      <button
        type="button"
        class="photo"
        disabled={more.off}
        aria-label={more.title}
        onClick={(e) => {
          act();
          if (e.detail > 0) e.currentTarget.blur();
        }}
        style={{ padding: `${css(2 * px)} ${css(5 * px)}`, border: 0, background: INK.edge, font: 'inherit' }}
      >
        {label}
      </button>
    );
    const row = (name: string, keys: string, children: ComponentChildren) => (
      <fieldset
        style={{ display: 'grid', gap: css(2 * px), margin: 0, padding: 0, border: 0, textAlign: 'center' }}
      >
        <legend style={{ padding: 0, margin: `0 auto ${css(2 * px)}` }}>
          {name} <span style={{ color: INK.warm }}>{keys}</span>
        </legend>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: css(2 * px) }}>
          {children}
        </div>
      </fieldset>
    );
    const value = (text: string, wide: number) => (
      <output style={{ minWidth: css(wide * px), padding: `${css(2 * px)} 0`, textAlign: 'center' }}>
        {text}
      </output>
    );
    return (
      <div
        role="dialog"
        aria-label="사진 모드"
        onPointerDown={(e) => {
          if (e.button === 0 && e.target === e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            model.drag(e.movementX * devicePixelRatio, e.movementY * devicePixelRatio, this.#scale);
        }}
        onWheel={(e) => this.#wheel(e.deltaY)}
        style={{
          position: 'absolute',
          inset: 0,
          cursor: 'grab',
          touchAction: 'none',
          userSelect: 'none',
          color: INK.text,
          font: `${EM * px}px/${LINE * px}px ${FAMILY}`,
        }}
      >
        <style>{`.photo{color:${INK.text};cursor:pointer;outline:0;white-space:nowrap}.photo:disabled{color:${INK.line};cursor:default}.photo:enabled:hover,.photo:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
        <div
          role="status"
          style={{
            position: 'absolute',
            left: '50%',
            top: css(16 * px),
            transform: 'translateX(-50%)',
            padding: `${css(3 * px)} ${css(8 * px)}`,
            background: INK.plate,
            visibility: this.#note.value ? 'visible' : 'hidden',
          }}
        >
          {this.#note.value}
        </div>
        {!this.#bare.value && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: css(12 * px),
              transform: 'translateX(-50%)',
              display: 'flex',
              alignItems: 'end',
              gap: css(10 * px),
              padding: css(6 * px),
              background: INK.plate,
              border: `${css(px)} solid ${INK.line}`,
              whiteSpace: 'nowrap',
              cursor: 'default',
            }}
          >
            {row(
              '구도',
              'WASD',
              button('처음으로 C', () => model.reset()),
            )}
            {row(
              '거리',
              '- +',
              <>
                {button('-', () => model.closer(-1), { title: '멀리', off: zoom === 0 })}
                {value(zoom ? `+${zoom}` : '보통', 24)}
                {button('+', () => model.closer(1), { title: '가까이', off: zoom === CLOSEST })}
              </>,
            )}
            {row(
              '방향',
              'Q E',
              <>
                {button('◀', () => model.turn(1), { title: '왼쪽으로 돌기', off: fixed })}
                {button('▶', () => model.turn(-1), { title: '오른쪽으로 돌기', off: fixed })}
              </>,
            )}
            {row(
              '자세',
              'R',
              fixed ? (
                value('쉬는 중', 44)
              ) : (
                <>
                  {button('◀', () => model.strike(-1), { title: '앞 자세' })}
                  {value(POSES[model.pose.value]?.name ?? '', 36)}
                  {button('▶', () => model.strike(1), { title: '다음 자세' })}
                </>
              ),
            )}
            {row(
              '찍기',
              'Space',
              button('찰칵', () => this.#shoot()),
            )}
            {row(
              '판',
              'H',
              button('감추기', () => {
                this.#bare.value = true;
              }),
            )}
            {row(
              '끝내기',
              'P',
              button('닫기', () => this.#toggle(false)),
            )}
          </div>
        )}
      </div>
    );
  };

  #rolled = 0;
  /** 트랙패드는 조금씩 여러 번 준다. 한 칸만큼 모이면 움직인다 */
  #wheel(by: number): void {
    this.#rolled += by;
    if (Math.abs(this.#rolled) < 80) return;
    this.#model.closer(this.#rolled < 0 ? 1 : -1);
    this.#rolled = 0;
  }
}
