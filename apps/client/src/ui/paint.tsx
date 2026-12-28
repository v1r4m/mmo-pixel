import type { CamperReply, Paint } from '@caravan/shared';
import { DECAL, PAINT_SIZES, PLAIN, paintCode, paintFrom } from '@caravan/shared';
import { signal } from '@preact/signals';
import { render } from 'preact';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';

/** 차의 가운데에서 이만큼 안에 서면 칠할 수 있다, m */
const NEAR = { x: 5, z: 4 };
/** 한 줄에 놓는 수와 색 한 칸의 크기, 글자 픽셀 */
const [ACROSS, CHIP] = [6, 13];
/** 램프의 단계 수와, 그 가운데 견본으로 보일 단계 */
const [STEPS, SHOWN] = [9, 5];
const css = (size: number): string => `${size}px`;

/** 고르는 자리들. 앞의 셋은 색, 뒤의 둘은 데칼 */
const SPOTS = ['아랫몸', '윗몸', '띠와 문', '창 사이 그림', '문 옆 그림'] as const;
const COLORS = '청록 크림 주황 빨강 풀빛 남색 자주 하양 숯 겨자 분홍 하늘'.split(' ');
const DECALS = '없음 달 해돋이 번개 고양이 꽃 찻잔 고래 우산 불가사리 버섯 음표'.split(' ');
const namesOf = (spot: number): readonly string[] => (spot < 3 ? COLORS : DECALS);

/** 자리마다 고른 번호를 한 줄로 늘어놓은 것 */
export const picksOf = ({ colors, decals }: Paint): readonly number[] => [...colors, ...decals];
/** 한 자리의 고른 것을 바꾼다 */
export const picked = (paint: Paint, spot: number, which: number): Paint =>
  paintFrom(
    picksOf(paint)
      .map((old, i) => (i === spot ? which : old))
      .join('.'),
  ) ?? paint;
/** 화살표로 옮긴 번호. 줄의 끝에서 멈춘다 */
export function stepped(which: number, key: string): number {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -ACROSS, ArrowDown: ACROSS }[key] ?? 0;
  const next = which + by;
  const count = PAINT_SIZES.colors;
  return next >= 0 && next < count ? next : which;
}

/** 밖에서 내 차 곁에 서면 G로 여닫는 칠하기. 고르는 대로 내 화면의 차에 보이고, 칠하기를 눌러야 남에게도 보인다 */
export class PaintPanel {
  /** 여는 중이거나 저장이 상태에 닿기를 기다리는 칠. 비면 차의 칠을 그대로 보인다 */
  readonly draft = signal<Paint | undefined>(undefined);
  readonly on = signal(false);
  readonly #root = document.createElement('div');
  readonly #ask: (to: Paint) => Promise<CamperReply>;
  readonly #near = signal(false);
  readonly #spot = signal(0);
  readonly #note = signal('');
  readonly #busy = signal(false);
  readonly #typing = signal(false);
  readonly #px = signal(2);
  #now: Paint = PLAIN;

  constructor(host: HTMLElement, ask: (to: Paint) => Promise<CamperReply>) {
    this.#ask = ask;
    host.append(this.#root);
    void loadFont();
    // 걷기와 감정표현보다 먼저 받는다
    addEventListener('keydown', this.#key, true);
    const typing = (): void => {
      this.#typing.value = document.activeElement instanceof HTMLInputElement;
    };
    addEventListener('focusin', typing);
    addEventListener('focusout', () => queueMicrotask(typing));
    render(<this.Panel />, this.#root);
  }

  readonly Panel = () => {
    if (!this.#near.value || this.#typing.value) return null;
    const px = this.#px.value;
    const skin = {
      position: 'absolute' as const,
      bottom: css(8 * px),
      background: INK.plate,
      border: `${css(px)} solid ${INK.line}`,
      color: INK.text,
      font: `${EM * px}px/${LINE * px}px ${FAMILY}`,
      userSelect: 'none' as const,
    };
    const look = (
      <style>{`.paint{cursor:pointer;outline:0;border:0;background:${INK.line};color:${INK.text};font:inherit;white-space:pre}.paint:disabled{opacity:.4;cursor:default}.paint:enabled:hover,.paint:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
    );
    const button = (label: string, key: string, act: () => void, enabled = true) => (
      <button
        type="button"
        class="paint"
        aria-label={label}
        disabled={!enabled}
        style={{ padding: `${css(2 * px)} ${css(5 * px)}` }}
        onClick={(e) => {
          act();
          e.currentTarget.blur();
        }}
      >
        {label} <span style={{ color: INK.warm }}>{key}</span>
      </button>
    );
    if (!this.on.value)
      return (
        <div style={{ ...skin, right: css(8 * px) }}>
          {look}
          {button('칠하기', 'G', () => this.toggle(true))}
        </div>
      );
    const picks = picksOf(this.draft.value ?? this.#now);
    const spot = this.#spot.value;
    return (
      <div
        role="dialog"
        aria-label="차 칠하기"
        style={{
          ...skin,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: css(4 * px),
          display: 'grid',
          gap: css(4 * px),
          width: 'max-content',
          maxWidth: '96vw',
          boxSizing: 'border-box',
        }}
      >
        {look}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: css(8 * px) }}>
          {SPOTS.map((label, i) => (
            <fieldset key={label} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
              <legend
                style={{ padding: 0, marginBottom: css(2 * px), color: i === spot ? INK.warm : INK.text }}
              >
                {i === spot ? `▶ ${label}` : label}
              </legend>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${ACROSS}, max-content)`,
                  gap: css(2 * px),
                }}
              >
                {namesOf(i).map((name, which) => (
                  <button
                    key={name}
                    type="button"
                    class="paint"
                    title={name}
                    aria-label={`${label} ${name}`}
                    aria-pressed={which === picks[i]}
                    onClick={(e) => {
                      this.#spot.value = i;
                      this.#pick(which);
                      if (e.detail > 0) e.currentTarget.blur();
                    }}
                    style={{
                      padding: css(px),
                      background: which === picks[i] ? INK.warm : i < 3 ? INK.edge : INK.line,
                    }}
                  >
                    <span style={sample(i, which, px)}>{i >= 3 && which === 0 ? '×' : ''}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: css(8 * px),
          }}
        >
          <span role="status">{this.#note.value || '화살표로 고르고, Tab으로 자리를 바꿔요'}</span>
          <span style={{ display: 'flex', gap: css(3 * px) }}>
            {button('그만두기', 'Esc', () => this.toggle(false), !this.#busy.value)}
            {button('이대로 칠하기', 'Enter', () => void this.#save(), !this.#busy.value)}
          </span>
        </div>
      </div>
    );
  };

  toggle(on = !this.on.value): void {
    if (this.#busy.value || on === this.on.value || (on && !this.#near.value)) return;
    this.on.value = on;
    this.#note.value = '';
    this.draft.value = on ? this.#now : undefined;
  }

  #pick(which: number): void {
    if (this.#busy.value) return;
    this.#note.value = '';
    this.draft.value = picked(this.draft.value ?? this.#now, this.#spot.value, which);
  }

  async #save(): Promise<void> {
    const { draft } = this;
    if (this.#busy.value || !draft.value) return;
    if (paintCode(draft.value) === paintCode(this.#now)) {
      this.toggle(false);
      return;
    }
    this.#busy.value = true;
    const reply = await this.#ask(draft.value).catch(() => undefined);
    this.#busy.value = false;
    if (reply?.ok) {
      // draft는 상태에 새 칠이 닿을 때 지운다. 먼저 지우면 옛 칠이 한순간 비친다
      this.on.value = false;
      return;
    }
    this.#note.value = !reply
      ? '서버에 닿지 않았어요. 다시 눌러 주세요'
      : reply.reason === 'fast'
        ? '잠시 뒤에 다시 해 주세요'
        : '지금은 할 수 없어요';
  }

  readonly #key = (e: KeyboardEvent): void => {
    if (!this.#near.value || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement)
      return;
    const act = (): (() => void) | undefined => {
      if (e.code === 'KeyG') return () => this.toggle();
      if (!this.on.value) return undefined;
      if (e.code.startsWith('Arrow'))
        return () => {
          const spot = this.#spot.value;
          this.#pick(stepped(picksOf(this.draft.value ?? this.#now)[spot] ?? 0, e.code));
        };
      if (e.code === 'Tab')
        return () => {
          const n = SPOTS.length;
          this.#spot.value = (this.#spot.value + (e.shiftKey ? n - 1 : 1)) % n;
        };
      if (e.code === 'Enter') return () => void this.#save();
      if (e.code === 'Escape') return () => this.toggle(false);
      // 감정표현 줄은 같은 자리에 뜬다
      return e.code === 'KeyQ' ? () => {} : undefined;
    };
    const mine = act();
    if (!mine) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat || e.code.startsWith('Arrow')) mine();
  };

  /** 화면을 그리기 전에 부른다. van은 내 차의 원점과 칠. 길에 선 내 차가 없으면 비운다 */
  update(
    me: { readonly x: number; readonly z: number; readonly within: number },
    van: { readonly x: number; readonly paint: string } | undefined,
    height: number,
  ): void {
    this.#px.value = letterScale(height) / devicePixelRatio;
    this.#now = (van && paintFrom(van.paint)) ?? PLAIN;
    this.#near.value =
      van !== undefined && me.within === 0 && Math.abs(me.x - van.x) < NEAR.x && me.z > 0 && me.z < NEAR.z;
    if (!this.#near.value) this.toggle(false);
    if (!this.on.value && this.draft.value && !this.#busy.value) this.#settle();
  }

  #waited = 0;
  /** 저장한 칠이 상태에 닿았으면 미리보기를 거둔다. 닿지 않아도 오래 붙들지 않는다 */
  #settle(): void {
    const same = this.draft.value && paintCode(this.draft.value) === paintCode(this.#now);
    if (!same && ++this.#waited < 120) return;
    this.#waited = 0;
    this.draft.value = undefined;
  }
}

/** 견본 한 칸 */
function sample(spot: number, which: number, px: number) {
  const common = { display: 'block', imageRendering: 'pixelated' as const, textAlign: 'center' as const };
  if (spot < 3) {
    const size = CHIP * px;
    return {
      ...common,
      width: css(size),
      height: css(size),
      background: `url(/baked/camper/coats_a.png) ${-SHOWN * size}px ${-which * size}px/${STEPS * size}px ${PAINT_SIZES.colors * size}px no-repeat`,
    };
  }
  const size = DECAL.size * px;
  return {
    ...common,
    width: css(size),
    height: css(size),
    background: `url(/baked/camper/decals_a.png) ${-which * size}px 0/${PAINT_SIZES.decals * size}px ${size}px no-repeat`,
  };
}
