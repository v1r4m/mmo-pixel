/** 차의 문 위에 뜨는 문패: 누구의 차인지와 들어갈 수 있는지. 내 차는 멀리서도 어느 쪽인지 알려 준다 */
import { ACCESS } from '@caravan/shared';
import type { Lens } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import type { Doorway } from '../net/zone.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

/** 문패가 보이는 거리와 흐려지기 시작하는 거리, m */
const [REACH, CLEAR] = [4.5, 3];
/** 문패가 걸리는 높이. 차양 위다, m */
const HIGH = 3.15;
/** 화면 가장자리에서 띄우는 틈, 글자 픽셀 */
const MARGIN = 8;

const WELCOME = { solo: '', party: '일행이 들어올 수 있어요', anyone: '누구나 들어올 수 있어요' } as const;

/** 문패의 두 줄 */
export function plate({ owner, mine, opens, access, parked }: Doorway): readonly [string, string] {
  if (mine) return [parked ? '내 차 (주차장)' : '내 차', parked ? '' : WELCOME[ACCESS[access] ?? 'solo']];
  return [`${owner}의 차`, opens ? '열려 있어요' : '잠겨 있어요'];
}

/** 보이는 정도, 0..1. 내 차는 언제나 보인다 */
export const clarity = ({ x, mine }: Doorway, at: number): number =>
  mine ? 1 : Math.min(1, Math.max(0, (REACH - Math.abs(x - at)) / (REACH - CLEAR)));

export class DoorPlates {
  readonly #layer = document.createElement('div');
  readonly #plates = new Map<string, { element: HTMLElement; drawn: string; w: number; h: number }>();
  /** 글꼴이 오면 너비가 달라지므로 다시 잰다 */
  #font = 0;

  constructor(host: HTMLElement) {
    this.#layer.style.cssText = `position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;color:${INK.text};font-family:${FAMILY};text-align:center`;
    host.append(this.#layer);
    void loadFont().then(() => this.#font++);
  }

  update(
    me: { readonly x: number; readonly within: number },
    doors: readonly Doorway[],
    lens: Lens,
    { width, height }: { readonly width: number; readonly height: number },
  ): void {
    const px = letterScale(height);
    const shown = me.within > 0.05 ? [] : doors.filter((door) => clarity(door, me.x) > 0);
    for (const door of shown) {
      const [x, y] = onScreen(lens, { x: door.x, y: HIGH, z: 0 });
      const way = x < 0 ? -1 : x > width ? 1 : 0;
      const plate = this.#plate(door, way, px);
      const margin = MARGIN * px;
      const left = Math.min(Math.max(x - plate.w / 2, margin), width - margin - plate.w);
      const { style } = plate.element;
      style.transform = `translate(${Math.round(left) / devicePixelRatio}px, ${Math.round(y - plate.h) / devicePixelRatio}px)`;
      style.opacity = String(clarity(door, me.x));
    }
    const kept = new Set(shown.map(({ key }) => key));
    for (const [key, { element }] of this.#plates)
      if (!kept.has(key)) {
        element.remove();
        this.#plates.delete(key);
      }
  }

  #plate(door: Doorway, way: number, scale: number): { element: HTMLElement; w: number; h: number } {
    const old = this.#plates.get(door.key);
    const [name, state] = plate(door);
    const drawn = JSON.stringify([name, state, way, scale, devicePixelRatio, this.#font]);
    if (old?.drawn === drawn) return old;
    const element = old?.element ?? document.createElement('div');
    if (!old) this.#layer.append(element);
    const px = scale / devicePixelRatio;
    const line = (text: string, color: string): HTMLElement => {
      const row = document.createElement('div');
      row.textContent = text;
      row.style.color = color;
      return row;
    };
    // 제 층에 올린다. 배경 층에 함께 그리면 걷는 동안 지나간 자리에 테두리 자국이 남는다
    element.style.cssText = `position:absolute;left:0;top:0;will-change:transform;width:max-content;white-space:pre;font-size:${EM * px}px;line-height:${LINE * px}px;text-shadow:${outlined(px)}`;
    element.replaceChildren(
      line(way < 0 ? `◀ ${name}` : way > 0 ? `${name} ▶` : name, INK.warm),
      // 화면 밖을 가리킬 때는 방향만 알린다
      ...(state && !way ? [line(state, INK.text)] : []),
    );
    const box = element.getBoundingClientRect();
    const made = {
      element,
      drawn,
      w: Math.ceil(box.width * devicePixelRatio),
      h: Math.ceil(box.height * devicePixelRatio),
    };
    this.#plates.set(door.key, made);
    return made;
  }
}
