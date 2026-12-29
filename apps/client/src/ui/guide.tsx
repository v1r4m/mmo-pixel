import { signal } from '@preact/signals';
import { render } from 'preact';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

const css = (size: number): string => `${size}px`;
/** 알림이 떠 있는 시간, ms */
const NOTE = 6000;
const FOLDED = 'caravan.guide';

/** 지금 있는 곳 */
export interface Here {
  /** 서버와 이어져 있다 */
  readonly online: boolean;
  /** G로 무엇을 꾸밀 수 있는지. 꾸밀 수 없는 곳이면 없다 */
  readonly decor: 'inside' | 'outside' | undefined;
  /** 아래쪽에 다른 판이 열려 있다 */
  readonly busy?: boolean;
}

type Row = readonly [key: string, label: string, usable: boolean];

/** 화면에 늘 떠 있는 조작 안내. 지금 할 수 없는 것은 흐리게 두고 어디서 되는지 적는다 */
export function rowsOf({ online, decor }: Here): readonly Row[] {
  const move: readonly Row[] = [
    ['WASD', '걷기', true],
    ['Shift', '달리기', true],
    ['E', '물건 쓰기', true],
  ];
  if (!online) return [...move, ['P', '사진', true]];
  return [
    ...move,
    ['G', decor === 'inside' ? '방 꾸미기' : decor ? '차 꾸미기' : '꾸미기', !!decor],
    ['B', '가방', true],
    ['Enter', '말하기', true],
    ['Q', '감정표현', true],
    ['P', '사진', true],
  ];
}

export const whyNot = (online: boolean): string =>
  online
    ? '내 차 안에 들어가거나 내 차 곁에 서서 G를 누르면 꾸밀 수 있어요'
    : '게임 서버에 이어지지 않아 꾸밀 수 없어요. 서버를 켜고 새로 고쳐 주세요';

export class Guide {
  readonly #here = signal<Here>({ online: false, decor: undefined });
  readonly #folded = signal(localStorage.getItem(FOLDED) === '1');
  readonly #note = signal('');
  readonly #px = signal(2);
  #hush: ReturnType<typeof setTimeout> | undefined;

  constructor(host: HTMLElement) {
    const root = document.createElement('div');
    host.append(root);
    void loadFont();
    // 꾸미는 판이 받은 G는 여기까지 오지 않는다
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyH') this.#fold();
      if (e.code === 'KeyG') this.#tell(whyNot(this.#here.value.online));
    });
    render(<this.Panel />, root);
  }

  readonly Panel = () => {
    const px = this.#px.value;
    const here = this.#here.value;
    if (here.busy) return null;
    const folded = this.#folded.value;
    const note =
      this.#note.value ||
      (here.online || folded ? '' : '혼자 걷는 중이에요. 꾸미기, 가방, 말하기는 게임 서버에 이어져야 해요');
    const Key = ({ name }: { readonly name: string }) => (
      <span
        style={{
          marginRight: css(3 * px),
          padding: `0 ${css(3 * px)}`,
          background: INK.warm,
          color: INK.edge,
          textShadow: 'none',
        }}
      >
        {name}
      </span>
    );
    return (
      <section
        aria-label="조작 안내"
        style={{
          position: 'absolute',
          left: css(8 * px),
          bottom: css(6 * px),
          // 오른쪽 아래는 꾸미기 단추의 자리다
          right: css(90 * px),
          font: `${css(EM * px)}/${css(LINE * px)} ${FAMILY}`,
          color: INK.text,
          whiteSpace: 'pre',
          userSelect: 'none',
          pointerEvents: 'none',
          textShadow: outlined(px),
        }}
      >
        <div role="status" style={{ marginBottom: css(4 * px), color: INK.warm, whiteSpace: 'normal' }}>
          {note}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${css(3 * px)} ${css(9 * px)}` }}>
          {!folded &&
            rowsOf(here).map(([key, label, usable]) => (
              <span key={key} style={{ opacity: usable ? 1 : 0.5 }}>
                <Key name={key} />
                {label}
              </span>
            ))}
          <button
            type="button"
            onClick={(e) => {
              this.#fold();
              e.currentTarget.blur();
            }}
            style={{
              padding: 0,
              border: 0,
              background: 'none',
              color: 'inherit',
              font: 'inherit',
              textShadow: 'inherit',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
          >
            <Key name="H" />
            {folded ? '조작 안내' : '접기'}
          </button>
        </div>
      </section>
    );
  };

  /** 화면을 그릴 때마다 부른다 */
  update(here: Here, height: number): void {
    this.#px.value = letterScale(height) / devicePixelRatio;
    const { online, decor, busy } = this.#here.value;
    if (online !== here.online || decor !== here.decor || busy !== here.busy) this.#here.value = here;
  }

  #fold(): void {
    this.#folded.value = !this.#folded.value;
    localStorage.setItem(FOLDED, this.#folded.value ? '1' : '0');
  }

  #tell(note: string): void {
    clearTimeout(this.#hush);
    this.#note.value = note;
    this.#hush = setTimeout(() => {
      this.#note.value = '';
    }, NOTE);
  }
}
