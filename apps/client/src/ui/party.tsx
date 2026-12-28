import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';
import type { PartyModel } from './partyModel.ts';

const css = (size: number): string => `${size}px`;

/** 왼쪽 위의 작은 판: 함께 다니는 사람, 나를 부른 사람, 일행의 말. 일행도 부름도 없으면 보이지 않는다 */
export class PartyPanel {
  readonly #root = document.createElement('div');
  readonly #px = signal(2);

  constructor(host: HTMLElement, model: PartyModel) {
    host.append(this.#root);
    void loadFont();
    const Button = ({ children, go }: { readonly children: ComponentChildren; readonly go: () => void }) => (
      <button
        type="button"
        class="mate"
        onClick={(e) => {
          go();
          // 붙들고 있으면 Enter가 말하기 대신 이것을 누른다
          if (e.detail > 0) e.currentTarget.blur();
        }}
        style={{
          padding: `${css(this.#px.value)} ${css(5 * this.#px.value)}`,
          border: 0,
          background: INK.line,
          color: INK.text,
          font: 'inherit',
          whiteSpace: 'nowrap',
        }}
      >
        {children}
      </button>
    );
    const Panel = () => {
      const px = this.#px.value;
      const plate = {
        padding: css(4 * px),
        background: INK.plate,
        border: `${css(px)} solid ${INK.line}`,
      };
      const [call] = model.invites.value;
      const mates = model.mates.value;
      return (
        <div
          style={{
            position: 'absolute',
            left: css(12 * px),
            top: css(12 * px),
            width: css(150 * px),
            display: 'grid',
            gap: css(4 * px),
            color: INK.text,
            font: `${css(EM * px)}/${css(LINE * px)} ${FAMILY}`,
            wordBreak: 'keep-all',
            overflowWrap: 'anywhere',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        >
          <style>{`.mate{cursor:pointer;outline:0;pointer-events:auto}.mate:hover,.mate:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
          {mates.length > 0 && (
            <section aria-label="일행" style={plate}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: INK.warm }}>일행</span>
                <Button go={() => void model.part(performance.now())}>떠나기</Button>
              </div>
              {mates.map(({ name, where }) => (
                <div
                  key={name}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: css(2 * px),
                  }}
                >
                  <span style={{ opacity: where === 'here' ? 1 : 0.6 }}>{name}</span>
                  {where === 'away' ? (
                    <Button go={() => void model.go(name)}>
                      {model.going.value ? '가는 중' : '따라가기'}
                    </Button>
                  ) : (
                    <span style={{ opacity: 0.6 }}>{where === 'off' ? '쉬는 중' : ''}</span>
                  )}
                </div>
              ))}
            </section>
          )}
          {call && (
            <section role="alertdialog" aria-label="일행으로 부름" style={plate}>
              <span style={{ color: INK.warm }}>{call.name}</span>님이 함께 다니자고 해요
              <div style={{ display: 'flex', gap: css(3 * px), marginTop: css(3 * px) }}>
                <Button go={() => void model.answer(call.from, true, performance.now())}>함께하기</Button>
                <Button go={() => void model.answer(call.from, false, performance.now())}>괜찮아요</Button>
              </div>
            </section>
          )}
          <div role="log" aria-label="일행의 말" style={{ textShadow: outlined(px) }}>
            {model.rows.value.map(({ name, text, until }) => (
              <div key={until}>
                {name && <span style={{ color: INK.warm }}>{name} </span>}
                {text}
              </div>
            ))}
          </div>
        </div>
      );
    };
    render(<Panel />, this.#root);
  }

  /** 화면 크기에 맞춘다 */
  fit(height: number): void {
    this.#px.value = letterScale(height) / devicePixelRatio;
  }
}
