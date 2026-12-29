import type { CamperReply, Exterior, Paint } from '@caravan/shared';
import {
  BARE,
  DECAL,
  EXTERIOR_COUNTS,
  exteriorCode,
  exteriorFrom,
  exteriorPicks,
  PAINT_SIZES,
  PLAIN,
  paintCode,
  paintFrom,
} from '@caravan/shared';
import { signal } from '@preact/signals';
import { render } from 'preact';
import { EM, FAMILY, INK, LINE, letterScale, loadFont } from './font.ts';

/** 차의 가운데에서 이만큼 안에 서면 겉모습을 바꿀 수 있다, m */
const NEAR = { x: 5, z: 4 };
/** 한 줄에 놓는 수와 색 한 칸의 크기, 글자 픽셀 */
const [ACROSS, CHIP] = [6, 13];
/** 램프의 단계 수와, 그 가운데 견본으로 보일 단계 */
const [STEPS, SHOWN] = [9, 5];
const css = (size: number): string => `${size}px`;

/** 차의 겉모습 */
export interface Outside {
  readonly paint: Paint;
  readonly exterior: Exterior;
}
const same = (a: Outside, b: Outside): boolean =>
  paintCode(a.paint) === paintCode(b.paint) && exteriorCode(a.exterior) === exteriorCode(b.exterior);

const PILES =
  '비움,방수포 더미,궤짝과 기름통,타이어,화분,여행 가방,얼음 상자,접시와 가방,태양판,자전거,물통,돌돌 만 담요'.split(
    ',',
  );
const SETS = '비움,접는 의자 둘,의자와 라디오,긴 걸상,눕는 의자,상과 걸상'.split(',');
/** 바깥 꾸밈의 자리들. 차례는 `EXTERIOR_COUNTS`와 같다 */
export const PLACES: readonly (readonly [label: string, names: readonly string[]])[] = [
  ...['지붕 1 (뒤)', '지붕 2', '지붕 3', '지붕 4', '지붕 5 (앞)'].map((label) => [label, PILES] as const),
  ['어닝', '접어 두기,줄무늬,민무늬,넓은 줄,물방울,기운 천'.split(',')],
  ['뒤쪽 창 밑', SETS],
  ['어닝 밑', SETS],
  ['전구', '없음,노란 전구,색 전구,종이등,작은 전구'.split(',')],
];
/** 바깥 꾸밈의 한 자리를 by만큼 넘긴다. 끝을 지나면 처음으로 돌아온다 */
export const turned = (exterior: Exterior, place: number, by: number): Exterior =>
  exteriorFrom(
    exteriorPicks(exterior)
      .map((old, i) => {
        const count = EXTERIOR_COUNTS[i] ?? 1;
        return i === place ? (old + by + count) % count : old;
      })
      .join('.'),
  ) ?? exterior;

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

type Tab = 'paint' | 'exterior';
/** 고른 것을 서버에 부탁하는 길 */
export type Asks = { readonly [K in Tab]: (to: Outside[K]) => Promise<CamperReply> };

/**
 * 밖에서 내 차 곁에 서면 G로 여닫는 겉모습 판. 칠과 바깥 꾸밈을 Q로 넘긴다.
 * 고르는 대로 내 화면의 차에 보이고, Enter를 눌러야 남에게도 보인다
 */
export class OutsidePanel {
  /** 여는 중이거나 저장이 상태에 닿기를 기다리는 겉모습. 비면 차의 것을 그대로 보인다 */
  readonly draft = signal<Outside | undefined>(undefined);
  readonly on = signal(false);
  readonly #root = document.createElement('div');
  readonly #ask: Asks;
  readonly #near = signal(false);
  readonly #tab = signal<Tab>('paint');
  /** 칠의 자리와 바깥 꾸밈의 자리 */
  readonly #spot = signal(0);
  readonly #place = signal(0);
  readonly #note = signal('');
  readonly #busy = signal(false);
  readonly #typing = signal(false);
  readonly #px = signal(2);
  #now: Outside = { paint: PLAIN, exterior: BARE };

  constructor(host: HTMLElement, ask: Asks) {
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

  /** 지금 G로 열 수 있는지 */
  get reachable(): boolean {
    return this.#near.value;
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
      <style>{`.outside{cursor:pointer;outline:0;border:0;background:${INK.line};color:${INK.text};font:inherit;white-space:pre}.outside:disabled{opacity:.4;cursor:default}.outside:enabled:hover,.outside:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm}}`}</style>
    );
    const button = (label: string, key: string, act: () => void, enabled = true) => (
      <button
        type="button"
        class="outside"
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
          {button('차 꾸미기', 'G', () => this.toggle(true))}
        </div>
      );
    const tab = this.#tab.value;
    return (
      <div
        role="dialog"
        aria-label="차 꾸미기"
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
        <div role="tablist" style={{ display: 'flex', alignItems: 'center', gap: css(3 * px) }}>
          {(['paint', 'exterior'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              class="outside"
              aria-selected={id === tab}
              style={{
                padding: `${css(px)} ${css(5 * px)}`,
                ...(id === tab && { background: INK.warm, color: INK.plate }),
              }}
              onClick={(e) => {
                this.#tab.value = id;
                e.currentTarget.blur();
              }}
            >
              {id === 'paint' ? '칠' : '짐과 마당'}
            </button>
          ))}
          <span>
            <span style={{ color: INK.warm }}>Q</span> 넘기기
          </span>
        </div>
        {tab === 'paint' ? <this.Colors /> : <this.Places />}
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
            {button('이대로 하기', 'Enter', () => void this.#save(), !this.#busy.value)}
          </span>
        </div>
      </div>
    );
  };

  /** 칠: 색 셋과 데칼 둘 */
  readonly Colors = () => {
    const px = this.#px.value;
    const picks = picksOf(this.#picked.paint);
    const spot = this.#spot.value;
    return (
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
                  class="outside"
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
    );
  };

  /** 바깥 꾸밈: 자리마다 이름을 좌우로 넘긴다. 무엇인지는 차에서 바로 보인다 */
  readonly Places = () => {
    const px = this.#px.value;
    const picks = exteriorPicks(this.#picked.exterior);
    const arrow = (place: number, by: number, label: string) => (
      <button
        type="button"
        class="outside"
        aria-label={label}
        style={{ padding: `0 ${css(3 * px)}` }}
        onClick={(e) => {
          this.#place.value = place;
          this.#turn(by);
          e.currentTarget.blur();
        }}
      >
        {by < 0 ? '◀' : '▶'}
      </button>
    );
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(5, ${css(108 * px)})`,
          gap: `${css(5 * px)} ${css(6 * px)}`,
        }}
      >
        {PLACES.map(([label, names], i) => {
          const here = i === this.#place.value;
          return (
            <fieldset key={label} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
              <legend style={{ padding: 0, color: here ? INK.warm : INK.text }}>
                {here ? `▶ ${label}` : label}
              </legend>
              <div style={{ display: 'flex', alignItems: 'center', background: INK.edge }}>
                {arrow(i, -1, `${label} 이전`)}
                <output aria-label={label} style={{ flex: 1, textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {names[picks[i] ?? 0]}
                </output>
                {arrow(i, 1, `${label} 다음`)}
              </div>
            </fieldset>
          );
        })}
      </div>
    );
  };

  get #picked(): Outside {
    return this.draft.value ?? this.#now;
  }

  toggle(on = !this.on.value): void {
    if (this.#busy.value || on === this.on.value || (on && !this.#near.value)) return;
    this.on.value = on;
    this.#note.value = '';
    this.draft.value = on ? this.#now : undefined;
  }

  #pick(which: number): void {
    if (this.#busy.value) return;
    this.#note.value = '';
    const { paint, exterior } = this.#picked;
    this.draft.value = { paint: picked(paint, this.#spot.value, which), exterior };
  }

  #turn(by: number): void {
    if (this.#busy.value) return;
    this.#note.value = '';
    const { paint, exterior } = this.#picked;
    this.draft.value = { paint, exterior: turned(exterior, this.#place.value, by) };
  }

  async #save(): Promise<void> {
    const { value: to } = this.draft;
    if (this.#busy.value || !to) return;
    if (same(to, this.#now)) {
      this.toggle(false);
      return;
    }
    this.#busy.value = true;
    const { paint, exterior } = this.#now;
    // 바뀐 것만 부탁한다. 앞의 것만 되었으면 남은 것을 다시 누르면 된다
    let reply: CamperReply | undefined = { ok: true };
    if (paintCode(to.paint) !== paintCode(paint))
      reply = await this.#ask.paint(to.paint).catch(() => undefined);
    if (reply?.ok && exteriorCode(to.exterior) !== exteriorCode(exterior))
      reply = await this.#ask.exterior(to.exterior).catch(() => undefined);
    this.#busy.value = false;
    if (reply?.ok) {
      // draft는 상태에 새 겉모습이 닿을 때 지운다. 먼저 지우면 옛것이 한순간 비친다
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
      const painting = this.#tab.value === 'paint';
      if (e.code.startsWith('Arrow'))
        return () => {
          if (painting) this.#pick(stepped(picksOf(this.#picked.paint)[this.#spot.value] ?? 0, e.code));
          else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
            this.#turn(e.code === 'ArrowLeft' ? -1 : 1);
          else {
            // 자리는 다섯씩 두 줄이다
            const next = this.#place.value + (e.code === 'ArrowUp' ? -5 : 5);
            if (next >= 0) this.#place.value = Math.min(next, PLACES.length - 1);
          }
        };
      if (e.code === 'Tab')
        return () => {
          const [at, n] = painting ? [this.#spot, SPOTS.length] : [this.#place, PLACES.length];
          at.value = (at.value + (e.shiftKey ? n - 1 : 1)) % n;
        };
      if (e.code === 'Enter') return () => void this.#save();
      if (e.code === 'Escape') return () => this.toggle(false);
      if (e.code !== 'KeyQ') return undefined;
      return () => {
        this.#tab.value = painting ? 'exterior' : 'paint';
      };
    };
    const mine = act();
    if (!mine) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat || e.code.startsWith('Arrow')) mine();
  };

  /** 화면을 그리기 전에 부른다. van은 내 차의 원점과 겉모습. 길에 선 내 차가 없으면 비운다 */
  update(
    me: { readonly x: number; readonly z: number; readonly within: number },
    van: { readonly x: number; readonly paint: string; readonly exterior: string } | undefined,
    height: number,
  ): void {
    this.#px.value = letterScale(height) / devicePixelRatio;
    this.#now = {
      paint: (van && paintFrom(van.paint)) ?? PLAIN,
      exterior: (van && exteriorFrom(van.exterior)) ?? BARE,
    };
    this.#near.value =
      van !== undefined && me.within === 0 && Math.abs(me.x - van.x) < NEAR.x && me.z > 0 && me.z < NEAR.z;
    if (!this.#near.value) this.toggle(false);
    if (!this.on.value && this.draft.value && !this.#busy.value) this.#settle();
  }

  #waited = 0;
  /** 저장한 겉모습이 상태에 닿았으면 미리보기를 거둔다. 닿지 않아도 오래 붙들지 않는다 */
  #settle(): void {
    if (this.draft.value && !same(this.draft.value, this.#now) && ++this.#waited < 120) return;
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
