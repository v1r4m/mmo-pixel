import type { Perch } from '@caravan/shared';
import { CAMPER, floorplan, sitsAt, TEXELS_PER_METER } from '@caravan/shared';
import type { Lens, Point } from '../engine/lens.ts';
import { onScreen, texelScale } from '../engine/lens.ts';
import { EM, FAMILY, INK, LINE, letterScale, loadFont, outlined } from './font.ts';

/** 쓸 수 있는 물건 하나와 표시가 뜨는 자리, m */
export interface Mark extends Point {
  readonly key: string;
  /** 곁에 서면 화살표 위에 뜨는 글 */
  readonly hint?: string;
  /** 어디에나 있는 것. 바로 곁에서만 띄운다 */
  readonly minor?: boolean;
}

interface Spot {
  readonly x: number;
  readonly z: number;
}

/** 표시가 다 보이는 거리와 사라지는 거리, m */
const [CLEAR, REACH] = [4.5, 6.5];
/** 벽처럼 어디에나 있는 기댈 곳은 이만큼 더 가까이 가야 보인다 */
const MINOR = 3;
/** 글이 뜨는 거리, m */
const NEAR = 1.4;
/** 자리에서 표시까지의 높이: 앉은 사람의 머리 위, 누운 자리 위, 기댄 사람의 머리 위, m */
const HIGH = { sit: 0.95, recline: 0.95, lie: 0.6, lean: 1.45 } as const;
/** 문 위쪽과, 나눔 상자에 세운 글판 위 */
const [LINTEL, LID] = [2.15, 1];

/** 보이는 정도, 0..1. 멀리 있는 것까지 다 띄우면 거리가 화살표로 덮인다 */
export const nearness = (at: Spot & Pick<Mark, 'minor'>, me: Spot): number => {
  const away = Math.hypot(at.x - me.x, at.z - me.z) * (at.minor ? MINOR : 1);
  return Math.min(1, Math.max(0, (REACH - away) / (REACH - CLEAR)));
};

/** 나란한 자리는 물건 하나로 묶는다. 다 찬 물건에는 띄우지 않는다 */
export function seatMarks(perches: readonly Perch[], others: readonly Spot[]): Mark[] {
  const things = new Map<string, Perch[]>();
  for (const perch of perches) {
    if (others.some((other) => sitsAt(perch, other))) continue;
    const { left, right, back, front } = perch.reach;
    const key = [left, right, back, front].map((v) => v.toFixed(2)).join(':');
    things.set(key, [...(things.get(key) ?? []), perch]);
  }
  return Array.from(things, ([key, seats]) => {
    const middle = seats.reduce((sum, { x }) => sum + x, 0) / seats.length;
    return {
      key: `seat:${key}`,
      x: middle,
      y: Math.max(...seats.map(({ rest, y }) => y + HIGH[rest])),
      z: Math.max(...seats.map(({ z }) => z)),
      ...(seats.every(({ rest }) => rest === 'lean') && { minor: true }),
    };
  });
}

/** 길에서 보이는 문. door는 문의 x */
export const doorMark = (key: string, door: number): Mark => ({
  key: `door:${key}`,
  x: door,
  y: LINTEL,
  z: 0.05,
  hint: '문 쪽으로 걸으면 들어가요',
});

/** 차 안에서 본 나가는 문 */
export const exitMark = (door: number): Mark => ({
  key: 'exit',
  x: door,
  y: LINTEL + 0.4,
  z: 0,
  hint: '아래로 걸으면 나가요',
});

/** 그 문이 달린 차의 나눔 상자 */
export function boxMark(key: string, door: number): Mark {
  const { x, w, front } = CAMPER.box;
  const van = door - floorplan([], 0).door.x;
  return {
    key: `box:${key}`,
    x: van + (x + w / 2 - CAMPER.size[0] / 2) / TEXELS_PER_METER,
    y: LID,
    z: front,
  };
}

/** 아래를 가리키는 화살표. #은 테두리, o는 속 */
const ARROW = [
  '#############',
  '#ooooooooooo#',
  '##ooooooooo##',
  ' ##ooooooo## ',
  '  ##ooooo##  ',
  '   ##ooo##   ',
  '    ##o##    ',
  '     ###     ',
  '      #      ',
];
const [WIDE, TALL] = [13, ARROW.length];
let drawn: string | undefined;
function arrow(): string {
  if (drawn) return drawn;
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: WIDE, height: TALL });
  const pen = canvas.getContext('2d');
  ARROW.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === ' ' || !pen) return;
      pen.fillStyle = c === '#' ? INK.edge : INK.warm;
      pen.fillRect(x, y, 1, 1);
    });
  });
  drawn = canvas.toDataURL();
  return drawn;
}

/** 쓸 수 있는 물건 위에서 까딱이는 화살표 */
export class Markers {
  readonly #layer = document.createElement('div');
  readonly #shown = new Map<string, { root: HTMLElement; hint: HTMLElement; drawn: string }>();

  constructor(host: HTMLElement) {
    this.#layer.style.cssText = `position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;color:${INK.text};font-family:${FAMILY}`;
    const style = document.createElement('style');
    // 텍셀 한 칸씩 끊어 움직인다. 움직임을 줄인 사람에게는 멈춰 있다
    style.textContent =
      '@keyframes nod{0%,100%{transform:translateY(0)}50%{transform:translateY(calc(var(--texel)*-2))}}.nod{animation:nod 1s steps(2,jump-none) infinite}@media(prefers-reduced-motion:reduce){.nod{animation:none}}';
    this.#layer.append(style);
    host.append(this.#layer);
    void loadFont();
  }

  update(me: Spot, marks: readonly Mark[], lens: Lens, height: number): void {
    const texel = texelScale(height) / devicePixelRatio;
    const px = letterScale(height) / devicePixelRatio;
    const kept = new Set<string>();
    for (const mark of marks) {
      const clear = nearness(mark, me);
      if (clear === 0) continue;
      kept.add(mark.key);
      const { root, hint } = this.#mark(mark, texel, px);
      const [x, y] = onScreen(lens, mark);
      root.style.transform = `translate(${Math.round(x) / devicePixelRatio}px, ${Math.round(y) / devicePixelRatio}px) translate(-50%, -100%)`;
      root.style.opacity = String(clear);
      hint.style.visibility = Math.hypot(mark.x - me.x, mark.z - me.z) < NEAR ? 'visible' : 'hidden';
    }
    for (const [key, { root }] of this.#shown)
      if (!kept.has(key)) {
        root.remove();
        this.#shown.delete(key);
      }
  }

  #mark(mark: Mark, texel: number, px: number) {
    const now = `${texel}/${px}/${mark.hint}`;
    const old = this.#shown.get(mark.key);
    if (old?.drawn === now) return old;
    old?.root.remove();
    const root = document.createElement('div');
    root.style.cssText = `position:absolute;left:0;top:0;will-change:transform;width:max-content;--texel:${texel}px`;
    const hint = document.createElement('div');
    hint.textContent = mark.hint ?? '';
    hint.style.cssText = `font-size:${EM * px}px;line-height:${LINE * px}px;margin-bottom:${2 * px}px;white-space:pre;text-align:center;text-shadow:${outlined(px)}`;
    const icon = document.createElement('div');
    icon.className = 'nod';
    icon.style.cssText = `width:${WIDE * texel}px;height:${TALL * texel}px;margin:0 auto;background:url(${arrow()}) 0 0/100% 100% no-repeat;image-rendering:pixelated`;
    root.append(...(mark.hint ? [hint] : []), icon);
    this.#layer.append(root);
    const made = { root, hint, drawn: now };
    this.#shown.set(mark.key, made);
    return made;
  }
}
