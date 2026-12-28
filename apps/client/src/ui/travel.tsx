import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import type { Lens, Point } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';
import type { Travel, TravelModel } from './travelModel.ts';
import { nameOf } from './travelModel.ts';

const css = (size: number): string => `${size}px`;
const clock = (left: number): string => `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

/** 도로 여행의 작은 판. 목적지는 운전석 밑에서 고르고, 나머지는 화면 위 가운데에 뜬다 */
export class TravelPanel {
  readonly #root = document.createElement('div');
  readonly #px = signal(2);

  constructor(host: HTMLElement, model: TravelModel) {
    this.#root.style.cssText = 'position:absolute;left:0;top:0';
    host.append(this.#root);
    void loadFont();
    const Button = ({ children, go }: { readonly children: ComponentChildren; readonly go: () => void }) => (
      <button
        type="button"
        class="travel"
        onClick={(e) => {
          go();
          // 붙들고 있으면 Enter가 말하기 대신 이것을 누른다
          if (e.detail > 0) e.currentTarget.blur();
        }}
        style={{
          padding: `${css(this.#px.value)} ${css(6 * this.#px.value)}`,
          border: 0,
          background: INK.line,
          color: INK.text,
          font: 'inherit',
        }}
      >
        {children}
      </button>
    );
    const Name = ({ to }: { readonly to: string }) => <span style={{ color: INK.warm }}>{nameOf(to)}</span>;
    const words = (now: Travel): { label: string; say: ComponentChildren; buttons: ComponentChildren } => {
      if (now.at === 'wheel')
        return {
          label: '목적지 고르기',
          say: '어디로 갈까요?',
          buttons: now.places.map(({ to, here }) => (
            <Button key={to} go={() => void model.go(to)}>
              {here ? '한 바퀴 돌고 오기' : nameOf(to)}
            </Button>
          )),
        };
      if (now.at === 'road')
        return {
          label: '도로 여행',
          say: (
            <>
              <Name to={now.to} /> 가는 길 {clock(now.left)}
            </>
          ),
          buttons: now.mine && <Button go={() => void model.skip()}>바로 도착하기</Button>,
        };
      const { to, driver, left, mine, ready } = now;
      if (mine)
        return {
          label: '출발',
          say: `함께 탄 사람의 대답을 기다려요 ${left}초`,
          buttons: <Button go={() => void model.stay()}>그만두기</Button>,
        };
      return {
        label: '출발',
        say: (
          <>
            <div>
              {driver}님의 차 · <Name to={to} /> 가는 길
            </div>
            {ready ? `${left}초 안에 떠나요` : `출발할까요? 싫으면 ${left}초 안에 내려요`}
          </>
        ),
        buttons: !ready && <Button go={() => void model.ready()}>좋아요</Button>,
      };
    };
    const Panel = () => {
      const now = model.shown.value;
      if (!now) return null;
      const px = this.#px.value;
      const { label, say, buttons } = words(now);
      return (
        <section
          aria-label={label}
          style={{
            position: 'absolute',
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
          <style>{`.travel{cursor:pointer;outline:0}.travel:hover,.travel:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
          <div>{model.note.value || say}</div>
          {buttons && (
            <div
              style={{ display: 'flex', justifyContent: 'center', gap: css(3 * px), marginTop: css(3 * px) }}
            >
              {buttons}
            </div>
          )}
        </section>
      );
    };
    render(<Panel />, this.#root);
  }

  /** wheel은 운전석의 발밑. 앉아 있지 않으면 비운다 */
  fit(lens: Lens, { width, height }: { width: number; height: number }, wheel: Point | undefined): void {
    const px = letterScale(height);
    this.#px.value = px / devicePixelRatio;
    const [x, y] = wheel ? onScreen(lens, wheel) : [width / 2, 12 * px];
    this.#root.style.transform = `translate(${Math.round(x) / devicePixelRatio}px, ${Math.round(y) / devicePixelRatio}px)`;
  }
}
