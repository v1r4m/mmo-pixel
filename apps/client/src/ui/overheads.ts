/** 머리 위에 뜨는 것: 이름표와 말풍선 */
import type { Gait, Look } from '@caravan/shared';
import { TEXELS_PER_METER } from '@caravan/shared';
import type { Lens } from '../engine/lens.ts';
import { onScreen, texelScale } from '../engine/lens.ts';
import { BUILDS } from '../looks/wardrobe.ts';
import { emoteIcon } from './emotes.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';
import type { Line, Speech } from './speech.ts';
import { stack } from './stack.ts';

/** 머리 위로 띄우는 틈, 텍셀 */
const GAP = 4;
/** 이름이 보이는 거리와 흐려지기 시작하는 거리, m */
const [REACH, CLEAR] = [6, 4.5];
/** 한꺼번에 띄우는 이름의 수. 가까운 사람부터 */
const MOST = 8;
/** 말풍선의 가장 넓은 폭, 글자 */
const WIDE = 18;

export interface Head {
  readonly id: string;
  /** 비우면 이름을 띄우지 않는다 */
  readonly name: string;
  readonly look: Look | undefined;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly within: number;
  readonly gait: Gait;
  /** 들어가 있는 차 */
  readonly home: string;
  /** 나의 일행. 이름이 따뜻한 색이다 */
  readonly mate?: boolean;
}

interface Label {
  readonly element: HTMLElement;
  /** 무엇을 그려 두었는지 */
  drawn: string;
  w: number;
  h: number;
}

/** 발에서 정수리까지, 텍셀. 앉으면 낮고 누우면 더 낮다 */
export const tall = ({ look, gait }: Pick<Head, 'look' | 'gait'>): number =>
  gait === 'lie'
    ? 16
    : (BUILDS[look?.build ?? 1]?.size ?? 56) - (gait === 'sit' ? 12 : gait === 'recline' ? 18 : 0);

export class Overheads {
  readonly #layer = document.createElement('div');
  readonly #labels = new Map<string, Label>();
  readonly #speech: Speech;
  /** 글꼴이 오면 너비가 달라지므로 다시 잰다 */
  #font = 0;

  constructor(host: HTMLElement, speech: Speech) {
    this.#speech = speech;
    this.#layer.style.cssText = `position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;color:${INK.text};font-family:${FAMILY}`;
    host.append(this.#layer);
    void loadFont().then(() => this.#font++);
  }

  /** me와 같은 쪽(집 안이나 밖)에 있는 사람만. 이름은 가까울 때만, 말은 멀어도 띄운다 */
  update(me: Head, others: readonly Head[], lens: Lens, height: number, now: number): void {
    const scale = letterScale(height);
    const near = [me, ...others]
      .filter(({ within }) => within > 0.5 === me.within > 0.5)
      .map((who) => ({
        who,
        lines: this.#speech.of(who.id, now),
        away: Math.hypot(who.x - me.x, who.z - me.z),
      }))
      .sort((a, b) => a.away - b.away);
    const names = new Set(near.filter(({ who, away }) => who.name && away < REACH).slice(0, MOST));
    // 말하는 사람이 먼저 자리를 갖는다
    const shown = near
      .filter((one) => one.lines.length || names.has(one))
      .sort((a, b) => Number(b.lines.length > 0) - Number(a.lines.length > 0))
      .map(({ who, lines, away }) => {
        const label = this.#label(who, lines, scale);
        const [x, y] = onScreen(lens, {
          x: who.x,
          y: who.y + (tall(who) + GAP) / TEXELS_PER_METER,
          z: who.z,
        });
        const talking = lines.length > 0;
        const { w, h } = label;
        const rise = talking ? height / 3 : h;
        const seen = talking ? 1 : Math.min(1, (REACH - away) / (REACH - CLEAR));
        return { id: who.id, label, seen, tag: { x, y, w, h, rise } };
      });
    const ys = stack(shown.map(({ tag }) => tag));
    shown.forEach(({ label: { element }, seen, tag }, i) => {
      const y = ys[i] ?? null;
      element.style.visibility = y === null ? 'hidden' : 'visible';
      if (y === null) return;
      const left = Math.round(tag.x - tag.w / 2) / devicePixelRatio;
      const top = Math.round(y - tag.h) / devicePixelRatio;
      element.style.transform = `translate(${left}px, ${top}px)`;
      element.style.opacity = String(seen);
    });
    const kept = new Set(shown.map(({ id }) => id));
    for (const [id, { element }] of this.#labels)
      if (!kept.has(id)) {
        element.remove();
        this.#labels.delete(id);
      }
  }

  #label({ id, name, mate = false }: Head, lines: readonly Line[], scale: number): Label {
    let label = this.#labels.get(id);
    if (!label) {
      const element = document.createElement('div');
      this.#layer.append(element);
      label = { element, drawn: '', w: 0, h: 0 };
      this.#labels.set(id, label);
    }
    const drawn = JSON.stringify([name, mate, lines, scale, devicePixelRatio, this.#font]);
    if (label.drawn === drawn) return label;
    const { element } = label;
    const px = scale / devicePixelRatio;
    // 문패와 마찬가지로 제 층에 올려야 움직인 자리에 자국이 남지 않는다
    element.style.cssText = `position:absolute;left:0;top:0;will-change:transform;width:max-content;display:flex;flex-direction:column;align-items:center;font-size:${EM * px}px;line-height:${LINE * px}px`;
    element.replaceChildren(
      // 말할 때는 이름이 말풍선 안으로 들어간다. 밖에 두면 여럿이 말할 때 누구의 것인지 헷갈린다
      ...lines.map((line, i) => bubble(i === 0 ? name : '', line, px, i === lines.length - 1)),
      ...(name && !lines.length ? [nameTag(name, px, mate)] : []),
    );
    const box = element.getBoundingClientRect();
    return Object.assign(label, {
      drawn,
      w: Math.ceil(box.width * devicePixelRatio),
      h: Math.ceil(box.height * devicePixelRatio),
    });
  }
}

function nameTag(name: string, px: number, mate: boolean): HTMLElement {
  const element = document.createElement('div');
  element.textContent = name;
  element.style.cssText = `padding:0 ${2 * px}px;white-space:pre;text-shadow:${outlined(px)};color:${mate ? INK.warm : INK.text}`;
  return element;
}

/** 모서리가 1픽셀 깎인 판. 마지막 말에만 꼬리가 달린다 */
function bubble(name: string, line: Line, px: number, last: boolean): HTMLElement {
  const element = document.createElement('div');
  if (name) {
    const who = document.createElement('div');
    who.textContent = name;
    who.style.color = INK.warm;
    element.append(who);
  }
  // 아이콘은 글자가 아니라 세상의 텍셀에 맞춘다
  element.append(
    typeof line === 'number' ? emoteIcon(line, texelScale(innerHeight * devicePixelRatio)) : line,
  );
  const n = (count: number): string => `${count * px}px`;
  element.style.cssText = `position:relative;box-sizing:border-box;max-width:${n(WIDE * EM)};margin:${n(1)} ${n(1)} ${n(last ? 6 : 2)};padding:${n(2)} ${n(5)};background:${INK.plate};box-shadow:0 ${n(-1)} ${INK.line},0 ${n(1)} ${INK.line},${n(-1)} 0 ${INK.line},${n(1)} 0 ${INK.line};word-break:keep-all;overflow-wrap:anywhere`;
  if (last)
    // 한 줄에 두 픽셀씩 좁아지는 계단 꼬리
    for (const [row, half] of [3, 2, 1].entries()) {
      const step = document.createElement('i');
      step.style.cssText = `position:absolute;left:50%;top:calc(100% + ${n(row)});width:${n(half * 2)};height:${n(1)};margin-left:${n(-half)};background:${INK.line}`;
      element.append(step);
    }
  return element;
}
