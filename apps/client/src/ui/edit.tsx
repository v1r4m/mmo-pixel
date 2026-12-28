import { ITEM_IDS, ITEMS } from '@caravan/content';
import type { Piece, Space } from '@caravan/shared';
import { CAMPER, furnitureOf, ROOM, spaceOf, support, TEXELS_PER_METER } from '@caravan/shared';
import { signal } from '@preact/signals';
import { render } from 'preact';
import type { Lens } from '../engine/lens.ts';
import { onScreen, texelScale } from '../engine/lens.ts';
import { WHY } from './ask.ts';
import type { EditModel, Way } from './editModel.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

/** 아이콘 한 칸과 그 둘레, 텍셀 */
const [ICON, PAD] = [24, 2];
const ARROWS: Readonly<Record<string, Way>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const css = (size: number): string => `${size}px`;
/** 꺼낼 것이 이보다 많으면 판을 넓힌다 */
const FEW = 6;
type Point = readonly [x: number, y: number];

/** 방의 텍셀 자리가 놓이는 화면 픽셀. van은 차의 원점 */
export function placed(lens: Lens, van: number, x: number, y: number, z: number): Point {
  const M = 1 / TEXELS_PER_METER;
  return onScreen(lens, { x: van + (x - CAMPER.size[0] / 2) * M, y: y * M, z: (z - ROOM.back) * M });
}

/** 가구를 붙잡는 점: 앞뒤와 위아래의 가운데 */
export const gripOf = (lens: Lens, van: number, { left, right, low, high, back, front }: Space): Point =>
  placed(lens, van, (left + right) / 2, (low + high) / 2, (back + front) / 2);

/** 화면의 한 점에 보이는 가구. 겹치면 앞의 것, 가구 위의 것은 받치는 것보다 먼저 */
export function under([px, py]: Point, layout: readonly Piece[], lens: Lens, van: number): Piece | undefined {
  let best: { piece: Piece; front: number } | undefined;
  for (const piece of layout) {
    const space = spaceOf(piece, layout);
    if (!space) continue;
    const { left, right, low, high, back, front } = space;
    const corners = [
      placed(lens, van, left, low, front),
      placed(lens, van, right, high, front),
      placed(lens, van, left, high, back),
      placed(lens, van, right, high, back),
    ];
    const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
    if (px < Math.min(...xs) || px > Math.max(...xs) || py < Math.min(...ys) || py > Math.max(...ys))
      continue;
    const base = support(piece, layout);
    const near = base ? (spaceOf(base, layout)?.front ?? front) + 0.5 : front;
    if (!best || near > best.front) best = { piece, front: near };
  }
  return best?.piece;
}

interface View {
  readonly lens: Lens;
  /** 차의 원점의 x, m */
  readonly van: number;
}

/** G로 여닫는 꾸미기. 마우스만으로도, 키보드만으로도 할 수 있다 */
export class EditPanel {
  readonly #root = document.createElement('div');
  readonly #model: EditModel;
  readonly #canvas: HTMLElement;
  readonly #scale = signal({ texel: 3, px: 2 });
  readonly #named = signal('');
  /** 글을 쓰는 동안에는 말하기 칸에 자리를 내준다 */
  readonly #typing = signal(false);
  #view: View | undefined;
  /** 붙잡은 점에서 포인터까지, 물리 픽셀 */
  #grip: Point = [0, 0];
  #drawn = '';

  constructor(host: HTMLElement, canvas: HTMLElement, model: EditModel) {
    this.#model = model;
    this.#canvas = canvas;
    host.append(this.#root);
    void loadFont();
    // 꾸미는 동안의 키와 포인터는 걷기, 말하기, 사람 누르기보다 먼저 받는다
    addEventListener('keydown', this.#key, true);
    addEventListener('pointermove', this.#move, true);
    addEventListener('pointerdown', this.#press, true);
    addEventListener('contextmenu', (e) => {
      if (model.on.value && e.target === canvas) e.preventDefault();
    });
    const typing = (): void => {
      this.#typing.value = document.activeElement instanceof HTMLInputElement;
    };
    addEventListener('focusin', typing);
    addEventListener('focusout', () => queueMicrotask(typing));
    render(<this.Panel />, this.#root);
  }

  readonly Panel = () => {
    const model = this.#model;
    if (!model.home.value || this.#typing.value) return null;
    const { texel, px } = this.#scale.value;
    const font = `${EM * px}px/${LINE * px}px ${FAMILY}`;
    const skin = {
      position: 'absolute' as const,
      bottom: css(8 * px),
      background: INK.plate,
      border: `${css(px)} solid ${INK.line}`,
      color: INK.text,
      font,
      userSelect: 'none' as const,
    };
    const look = (
      <style>{`.edit{cursor:pointer;outline:0;border:0;background:${INK.line};color:${INK.text};font:inherit;white-space:pre}.edit:disabled{opacity:.4;cursor:default}.edit:enabled:hover,.edit:focus-visible{box-shadow:0 0 0 ${px}px ${INK.warm};z-index:1}`}</style>
    );
    const button = (label: string, key: string, act: () => void, enabled = true) => (
      <button
        type="button"
        class="edit"
        aria-label={label}
        disabled={!enabled}
        style={{ padding: `${css(2 * px)} ${css(5 * px)}` }}
        onClick={(e) => {
          act();
          // 붙들고 있으면 스페이스가 놓기 대신 이것을 다시 누른다
          e.currentTarget.blur();
        }}
      >
        {label} <span style={{ color: INK.warm }}>{key}</span>
      </button>
    );
    if (!model.on.value)
      return (
        <div style={{ ...skin, right: css(8 * px) }}>
          {look}
          {button('꾸미기', 'G', () => model.toggle(true))}
        </div>
      );
    const held = model.held.value;
    const aimed = held ?? model.layout.value.find(({ id }) => id === model.aim.value);
    const name = this.#named.value || (aimed ? ITEMS[aimed.kind].name : '');
    const wrong = held ? model.wrong.value : undefined;
    const usual = held
      ? '화살표나 마우스로 옮기고, R이나 마우스 오른쪽으로 돌려요'
      : aimed
        ? '누르거나 스페이스로 들어요'
        : '가구를 누르거나 화살표로 골라요. 아래는 창고와 가방에 있는 것';
    const free = !model.busy.value;
    return (
      <div
        role="dialog"
        aria-label="꾸미기"
        style={{
          ...skin,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: css(4 * px),
          display: 'grid',
          gap: css(4 * px),
          // 안의 줄이 길어도 판은 늘어나지 않고 줄이 구른다
          gridTemplateColumns: 'minmax(0, 1fr)',
          width: css((model.stock.value.length > FEW ? 560 : 420) * px),
          maxWidth: '96vw',
          boxSizing: 'border-box',
        }}
      >
        {look}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: css(8 * px) }}>
          <span role="status" style={{ wordBreak: 'keep-all', paddingLeft: css(px) }}>
            {name && <span style={{ color: INK.warm, marginRight: css(10 * px) }}>{name}</span>}
            {model.note.value || (wrong ? WHY[wrong] : usual)}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: css(4 * px) }}>
          <div
            // 바퀴는 위아래로 굴러도 줄은 옆으로 간다
            onWheel={(e) => {
              e.currentTarget.scrollLeft += e.deltaX || e.deltaY;
            }}
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              gap: css(texel),
              padding: css(px),
              minHeight: css((ICON + PAD * 2) * texel),
              overflowX: 'auto',
              alignItems: 'center',
              scrollbarWidth: 'thin',
              scrollbarColor: `${INK.line} transparent`,
            }}
          >
            {model.stock.value.length === 0 && <span>꺼내 놓을 가구가 없어요</span>}
            {model.stock.value.map(({ item, qty }) => (
              <button
                key={item}
                type="button"
                class="edit"
                disabled={!free}
                aria-label={`${ITEMS[item].name} ${qty}개, 꺼내 들기`}
                onClick={(e) => {
                  model.take(item);
                  this.#grip = [0, 0];
                  this.#named.value = '';
                  e.currentTarget.blur();
                }}
                onPointerEnter={() => {
                  this.#named.value = ITEMS[item].name;
                }}
                onPointerLeave={() => {
                  this.#named.value = '';
                }}
                onFocus={() => {
                  this.#named.value = ITEMS[item].name;
                }}
                onBlur={() => {
                  this.#named.value = '';
                }}
                style={{ position: 'relative', flex: 'none', padding: css(PAD * texel) }}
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
                  <span
                    style={{
                      position: 'absolute',
                      right: css(px),
                      bottom: css(-px),
                      textShadow: outlined(px),
                    }}
                  >
                    {qty}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: css(3 * px) }}>
            {held
              ? button('놓기', '스페이스', () => void model.drop(), !wrong)
              : button('들기', '스페이스', () => this.#lift(), free && aimed !== undefined)}
            {button(
              '돌리기',
              'R',
              () => this.#turn(),
              free && aimed !== undefined && furnitureOf(aimed.kind).on !== 'wall',
            )}
            {button('치우기', 'X', () => void model.stow(), free && aimed !== undefined)}
            {held
              ? button('그만두기', 'Esc', () => model.cancel())
              : button('끝내기', 'G', () => model.toggle(false))}
          </div>
        </div>
      </div>
    );
  };

  #lift(): void {
    this.#model.lift();
    this.#grip = [0, 0];
  }

  #turn(): void {
    this.#model.turn();
  }

  readonly #key = (e: KeyboardEvent): void => {
    const model = this.#model;
    if (!model.home.value || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement)
      return;
    const mine = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.code === 'KeyG') {
      mine();
      if (!e.repeat) model.toggle();
      return;
    }
    if (!model.on.value) return;
    const way = ARROWS[e.code];
    if (way) {
      mine();
      model.step(way);
      return;
    }
    // 눌러 둔 단추에서는 브라우저가 단추를 누른다
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
    const act = {
      Space: () => (model.held.value ? void model.drop() : this.#lift()),
      KeyR: () => this.#turn(),
      KeyX: () => void model.stow(),
      Escape: () => (model.held.value ? model.cancel() : model.toggle(false)),
      Tab: () => this.#tab(e.shiftKey ? -1 : 1),
      // 감정표현 줄과 문의 판은 같은 자리에 뜬다
      KeyQ: () => {},
      KeyF: () => {},
    }[e.code];
    if (!act) return;
    mine();
    if (!e.repeat || e.code === 'Tab') act();
  };

  /** 창고의 것과 단추 사이만 돈다 */
  #tab(by: 1 | -1): void {
    const buttons = [...this.#root.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = now < 0 ? (by > 0 ? 0 : -1) : (now + by) % buttons.length;
    buttons.at(next)?.focus();
  }

  #at(e: PointerEvent): Point | undefined {
    if (!this.#model.on.value || e.target !== this.#canvas) return undefined;
    e.stopPropagation();
    const { left, top } = this.#canvas.getBoundingClientRect();
    return [(e.clientX - left) * devicePixelRatio, (e.clientY - top) * devicePixelRatio];
  }

  readonly #move = (e: PointerEvent): void => {
    const [at, view, model] = [this.#at(e), this.#view, this.#model];
    if (!at || !view) return;
    if (model.held.value) {
      const [x, y] = [at[0] - this.#grip[0], at[1] - this.#grip[1]];
      model.seek((space) => {
        const [gx, gy] = gripOf(view.lens, view.van, space);
        return Math.hypot(gx - x, gy - y);
      });
    } else model.aim.value = under(at, model.layout.value, view.lens, view.van)?.id;
    this.#canvas.style.cursor = model.held.value ? 'grabbing' : model.aim.value ? 'grab' : '';
  };

  readonly #press = (e: PointerEvent): void => {
    const [at, view, model] = [this.#at(e), this.#view, this.#model];
    if (!at || !view) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (e.button === 2) this.#turn();
    if (e.button !== 0) return;
    if (model.held.value) {
      void model.drop();
      return;
    }
    const piece = under(at, model.layout.value, view.lens, view.van);
    model.aim.value = piece?.id;
    const space = piece && spaceOf(piece, model.layout.value);
    if (!space) return;
    model.lift(piece.id);
    const [gx, gy] = gripOf(view.lens, view.van, space);
    this.#grip = [at[0] - gx, at[1] - gy];
    this.#canvas.style.cursor = 'grabbing';
  };

  /** 화면을 그린 뒤 부른다 */
  update(lens: Lens, van: number, height: number): void {
    if (this.#view && !this.#model.on.value) this.#canvas.style.cursor = '';
    this.#view = this.#model.on.value ? { lens, van } : undefined;
    const drawn = `${height}/${devicePixelRatio}`;
    if (drawn === this.#drawn) return;
    this.#drawn = drawn;
    this.#scale.value = {
      texel: texelScale(height) / devicePixelRatio,
      px: letterScale(height) / devicePixelRatio,
    };
  }
}
