/** 이름표. 픽셀 글꼴을 화면 픽셀의 정수배로만 쓴다. (docs/design/02-art-bible.md §8) */
import { TEXELS_PER_METER } from '@caravan/shared';
import font from 'galmuri/dist/Galmuri11.woff2?url';
import type { Lens } from '../engine/lens.ts';
import { onScreen } from '../engine/lens.ts';
import { BUILDS } from '../looks/wardrobe.ts';
import type { Neighbor } from '../net/zone.ts';

/** 글꼴의 설계 크기, 글자 픽셀 */
const EM = 12;
/** 머리 위로 띄우는 틈, 텍셀 */
const GAP = 4;
/** 이름이 보이는 거리와 흐려지기 시작하는 거리, m */
const [REACH, CLEAR] = [6, 4.5];
/** 한꺼번에 띄우는 수. 가까운 사람부터 */
const MOST = 8;

export interface Tag {
  /** 아래 가운데, 물리 픽셀 */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * 겹치는 이름표를 위로 한 줄까지만 밀어 올린다. 앞에 준 것이 제자리를 갖는다.
 * 더 밀리면 누구의 이름인지 알 수 없으므로 감춘다. 고친 y를, 감출 것은 null을 돌려준다
 */
export function stack(tags: readonly Tag[]): (number | null)[] {
  const placed: Tag[] = [];
  return tags.map((tag) => {
    let y = tag.y;
    // 아래에서 위로 훑으므로 한 번이면 된다
    for (const other of [...placed].sort((a, b) => b.y - a.y))
      if (Math.abs(other.x - tag.x) * 2 < other.w + tag.w && y > other.y - other.h && y - tag.h < other.y)
        y = other.y - other.h;
    if (tag.y - y > tag.h) return null;
    placed.push({ ...tag, y });
    return y;
  });
}

/** 글자 픽셀 하나가 차지하는 화면 픽셀 */
export const letterScale = (height: number): number => Math.max(1, Math.round(height / 540));

/** 키, 텍셀 */
const tall = ({ look }: Neighbor): number => BUILDS[look?.build ?? 1]?.size ?? 56;

interface Label {
  readonly element: HTMLElement;
  name: string;
  scale: number;
  w: number;
  h: number;
}

export class NameTags {
  readonly #layer = document.createElement('div');
  readonly #labels = new Map<string, Label>();

  constructor(host: HTMLElement) {
    const face = new FontFace('Galmuri11', `url(${font})`);
    document.fonts.add(face);
    // 글꼴이 오면 너비가 달라지므로 다시 잰다
    face.load().then(
      () => {
        for (const label of this.#labels.values()) label.scale = 0;
      },
      (cause: unknown) => console.error('글꼴을 읽지 못했다:', cause),
    );
    this.#layer.style.cssText =
      'position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;color:#e4e8f4;white-space:pre';
    this.#layer.style.fontFamily = 'Galmuri11, sans-serif';
    host.append(this.#layer);
  }

  /** me와 같은 쪽(집 안이나 밖)에 있는 가까운 사람의 이름만 띄운다 */
  update(
    everyone: readonly (readonly [id: string, who: Neighbor])[],
    me: { readonly x: number; readonly z: number; readonly within: number },
    lens: Lens,
    height: number,
  ): void {
    const near = everyone
      .filter(([, { within }]) => within > 0.5 === me.within > 0.5)
      .map(([id, who]) => ({ id, who, away: Math.hypot(who.x - me.x, who.z - me.z) }))
      .filter(({ away }) => away < REACH)
      .sort((a, b) => a.away - b.away)
      .slice(0, MOST);
    const scale = letterScale(height);
    const shown = near.map(({ id, who, away }) => {
      const label = this.#label(id, who.name, scale);
      const [x, y] = onScreen(lens, { x: who.x, y: who.y + (tall(who) + GAP) / TEXELS_PER_METER, z: who.z });
      return { label, away, tag: { x, y, w: label.w, h: label.h } };
    });
    const ys = stack(shown.map(({ tag }) => tag));
    shown.forEach(({ label: { element }, away, tag }, i) => {
      const y = ys[i] ?? null;
      element.style.visibility = y === null ? 'hidden' : 'visible';
      if (y === null) return;
      const left = Math.round(tag.x - tag.w / 2) / devicePixelRatio;
      const top = Math.round(y - tag.h) / devicePixelRatio;
      element.style.transform = `translate(${left}px, ${top}px)`;
      element.style.opacity = String(Math.min(1, (REACH - away) / (REACH - CLEAR)));
    });
    const kept = new Set(near.map(({ id }) => id));
    for (const [id, { element }] of this.#labels)
      if (!kept.has(id)) {
        element.remove();
        this.#labels.delete(id);
      }
  }

  #label(id: string, name: string, scale: number): Label {
    let label = this.#labels.get(id);
    if (!label) {
      const element = document.createElement('div');
      this.#layer.append(element);
      label = { element, name: '', scale: 0, w: 0, h: 0 };
      this.#labels.set(id, label);
    }
    if (label.name !== name || label.scale !== scale) {
      const { element } = label;
      const px = scale / devicePixelRatio;
      const edge = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => `${x * px}px ${y * px}px #12152a`));
      element.textContent = name;
      element.style.cssText = `position:absolute;left:0;top:0;font-size:${EM * px}px;line-height:${(EM + 2) * px}px;padding:0 ${2 * px}px;text-shadow:${edge.join(',')}`;
      const box = element.getBoundingClientRect();
      Object.assign(label, {
        name,
        scale,
        w: box.width * devicePixelRatio,
        h: box.height * devicePixelRatio,
      });
    }
    return label;
  }
}
