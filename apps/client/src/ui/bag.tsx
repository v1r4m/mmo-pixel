import type { ItemId } from '@caravan/content';
import { ITEM_IDS, ITEMS } from '@caravan/content';
import type { Shelf as ShelfId } from '@caravan/shared';
import type { Signal } from '@preact/signals';
import { signal } from '@preact/signals';
import { render } from 'preact';
import { texelScale } from '../engine/lens.ts';
import type { BagModel } from './bagModel.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

/** 아이콘 한 칸과 그 둘레, 텍셀 */
const [ICON, PAD] = [24, 4];
const [COLUMNS, ROWS] = [4, 2];
/** 이보다 많으면 굴려 본다 */
const MOST_ROWS = 4;
const SLOT = '#1c2144';
/** 빈 칸의 바닥과, 눌린 듯한 윗선 */
const [HOLLOW, SHADE] = ['#151936', '#0d1022'];
/** 물건을 고르는 창은 뒤의 사람이 얼룩처럼 비치지 않게 다른 판보다 짙다 */
const PLATE = '#12152af2';
const TITLES: Readonly<Record<ShelfId, string>> = { bag: '가방', storage: '창고', box: '나눔 상자' };
const TOWARD: Readonly<Record<ShelfId, string>> = {
  bag: '가방으로',
  storage: '창고로',
  box: '나눔 상자로',
};

interface Scale {
  /** 텍셀 하나와 글자 픽셀 하나의 CSS 크기 */
  readonly texel: number;
  readonly px: number;
}

/** Preact 11은 숫자에 px를 붙여 주지 않는다 */
const css = (size: number): string => `${size}px`;

function Slot({ held, to, model, texel, px, named }: Scale & SlotProps) {
  const size = css((ICON + PAD * 2) * texel);
  const box = { width: size, height: size, padding: css(PAD * texel), boxSizing: 'border-box' as const };
  if (!held)
    return <div style={{ ...box, background: HOLLOW, boxShadow: `inset 0 ${css(texel)} ${SHADE}` }} />;
  const { item, qty } = held;
  const { name } = ITEMS[item];
  const label = `${name}${qty > 1 ? ` ${qty}개` : ''}`;
  return (
    <button
      type="button"
      class="slot"
      disabled={!to}
      aria-label={to ? `${label}, ${TOWARD[to]} 옮기기` : label}
      onClick={(e) => {
        if (to) model.move(item, to, e.shiftKey);
        // 마우스로 누른 뒤에는 놓아준다. 붙들고 있으면 Enter가 말하기 대신 이것을 누른다
        if (e.detail > 0) e.currentTarget.blur();
      }}
      onPointerEnter={() => {
        named.value = name;
      }}
      onPointerLeave={() => {
        named.value = '';
      }}
      onFocus={() => {
        named.value = name;
      }}
      onBlur={() => {
        named.value = '';
      }}
      style={{ ...box, position: 'relative', border: 0, background: SLOT, font: 'inherit', color: INK.text }}
    >
      <span
        style={{
          display: 'block',
          width: css(ICON * texel),
          height: css(ICON * texel),
          background: `url(/baked/ui/items_a.png) ${-ITEM_IDS.indexOf(item) * ICON * texel}px 0/${ICON * ITEM_IDS.length * texel}px ${ICON * texel}px no-repeat`,
          imageRendering: 'pixelated',
        }}
      />
      {qty > 1 && (
        <span style={{ position: 'absolute', right: css(px), bottom: css(-px), textShadow: outlined(px) }}>
          {qty}
        </span>
      )}
    </button>
  );
}
interface SlotProps {
  readonly held: { readonly item: ItemId; readonly qty: number } | undefined;
  /** 누르면 갈 곳. 없으면 볼 수만 있다 */
  readonly to: ShelfId | undefined;
  readonly model: BagModel;
  /** 가리키고 있는 것의 이름. 떠나면 빈 글 */
  readonly named: Signal<string>;
}

function Shelf({ store, ...rest }: Scale & Omit<SlotProps, 'held' | 'to'> & { readonly store: ShelfId }) {
  const { model, texel, px } = rest;
  const held = ITEM_IDS.flatMap((item) => {
    const from = store === 'box' ? model.shared.value : model.held.value[store];
    const qty = from.find((one) => one.item === item)?.qty;
    return qty ? [{ item, qty }] : [];
  });
  const slots = Math.max(COLUMNS * ROWS, Math.ceil(held.length / COLUMNS) * COLUMNS);
  const near = model.home.value ? 'storage' : model.box.value ? 'box' : undefined;
  const other = store === 'bag' ? near : 'bag';
  const owner = store === 'box' && !model.box.value?.mine ? model.box.value?.owner : undefined;
  const title = owner === undefined ? TITLES[store] : `${owner}의 ${TITLES[store]}`;
  const row = (ICON + PAD * 2 + 1) * texel;
  return (
    <section aria-label={title}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: css(4 * px),
          // 주인의 이름이 길어도 판이 넓어지지 않는다
          ...{ width: 0, minWidth: '100%' },
          marginBottom: css(2 * px),
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ color: INK.warm, overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
        <span>{rest.named.value}</span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${COLUMNS}, max-content)`,
          gap: css(texel),
          // 넘치면 마지막 줄이 반만 보여 더 있음을 알린다
          maxHeight: css((slots > COLUMNS * MOST_ROWS ? MOST_ROWS - 0.5 : MOST_ROWS) * row),
          overflowY: slots > COLUMNS * MOST_ROWS ? 'auto' : 'visible',
          scrollbarWidth: 'thin',
          scrollbarColor: `${INK.line} transparent`,
        }}
      >
        {Array.from({ length: slots }, (_, i) => (
          <Slot
            key={held[i]?.item ?? i}
            {...rest}
            held={held[i]}
            to={model.known.value ? other : undefined}
          />
        ))}
      </div>
    </section>
  );
}

/** B로 여닫는 가방. 차 안에서는 창고가 함께 열린다 */
export class BagPanel {
  readonly #root = document.createElement('div');
  readonly #scale = signal<Scale>({ texel: 3, px: 2 });
  readonly #named: Readonly<Record<ShelfId, Signal<string>>> = {
    bag: signal(''),
    storage: signal(''),
    box: signal(''),
  };
  #drawn = '';

  constructor(host: HTMLElement, model: BagModel) {
    host.append(this.#root);
    void loadFont();
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyB') model.toggle();
      if (e.code === 'Escape') model.toggle(false);
    });
    const Panel = () => {
      if (!model.open.value) return null;
      const { texel, px } = this.#scale.value;
      const shelf = { model, texel, px };
      const boxed = !model.home.value && model.box.value !== undefined;
      const usual = model.home.value || boxed ? '누르면 하나, Shift로 모두' : '창고는 차 안에서 열 수 있어요';
      return (
        <div
          role="dialog"
          aria-label="가방"
          style={{
            position: 'absolute',
            right: css(10 * texel),
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'grid',
            gap: css(5 * px),
            padding: css(5 * texel),
            background: PLATE,
            border: `${texel}px solid ${INK.line}`,
            color: INK.text,
            font: `${EM * px}px/${LINE * px}px ${FAMILY}`,
            userSelect: 'none',
          }}
        >
          <style>{`.slot{cursor:pointer;outline:0}.slot:disabled{cursor:default}.slot:enabled:hover,.slot:focus-visible{box-shadow:0 0 0 ${texel}px ${INK.warm};z-index:1}`}</style>
          {model.home.value && <Shelf store="storage" named={this.#named.storage} {...shelf} />}
          {boxed && <Shelf store="box" named={this.#named.box} {...shelf} />}
          <Shelf store="bag" named={this.#named.bag} {...shelf} />
          <div
            role="status"
            style={{ width: 0, minWidth: '100%', minHeight: css(LINE * px), wordBreak: 'keep-all' }}
          >
            {model.note.value || usual}
          </div>
        </div>
      );
    };
    render(<Panel />, this.#root);
  }

  /** 화면 크기에 맞춘다 */
  fit(height: number): void {
    const drawn = `${height}/${devicePixelRatio}`;
    if (drawn === this.#drawn) return;
    this.#drawn = drawn;
    this.#scale.value = {
      texel: texelScale(height) / devicePixelRatio,
      px: letterScale(height) / devicePixelRatio,
    };
  }
}
