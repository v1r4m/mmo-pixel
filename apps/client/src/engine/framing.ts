import type { Point } from './lens.ts';

/** 한 구역의 구도 */
export interface Framing {
  /** 내려보는 각, 도 */
  readonly pitch: number;
  /** 주인공의 발에서 화면 가운데까지의 높이, m */
  readonly lift: number;
  /** 구역이 보여 주려는 곳의 x와, 거기로 당기는 정도 0..1. 0이면 주인공이 늘 가운데다 */
  readonly toward: { readonly x: number; readonly pull: number };
}

export interface Zone extends Framing {
  readonly left: number;
  readonly right: number;
  readonly back: number;
  readonly front: number;
  /** 구역 밖 이만큼에서부터 섞기 시작한다, m */
  readonly ease: number;
}

export interface View {
  readonly focus: Point;
  readonly pitch: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, f: number): number => a + (b - a) * f;

export function framed({ pitch, lift, toward }: Framing, at: Point): View {
  // 초점의 z는 주인공이다: 인물의 텍셀이 정수배가 되고 심도가 흐리지 않는다
  return { focus: { x: mix(at.x, toward.x, toward.pull), y: at.y + lift, z: at.z }, pitch };
}

export const blend = (a: View, b: View, f: number): View => ({
  focus: {
    x: mix(a.focus.x, b.focus.x, f),
    y: mix(a.focus.y, b.focus.y, f),
    z: mix(a.focus.z, b.focus.z, f),
  },
  pitch: mix(a.pitch, b.pitch, f),
});

/** 자리만으로 정해지는 구도. 시간을 재지 않으므로 어디로 걸어 왔든 같은 자리는 같은 그림이다 */
export function viewAt(usual: Framing, zones: readonly Zone[], at: Point): View {
  return zones.reduce(
    (view, zone) => {
      const away = Math.hypot(
        Math.max(zone.left - at.x, 0, at.x - zone.right),
        Math.max(zone.back - at.z, 0, at.z - zone.front),
      );
      return away >= zone.ease ? view : blend(view, framed(zone, at), smooth(1 - away / zone.ease));
    },
    framed(usual, at),
  );
}
