import type { Seat } from '@caravan/shared';
import { exteriorCode, paintCode } from '@caravan/shared';
import type { Object3D, UniformNode, Vector3 } from 'three/webgpu';
import { LIT } from '../engine/lamps.ts';
import type { Camper, Dress, Hand, Livery, Shade, Shell } from './camper.ts';
import { CHIMNEY, glimmer } from './camper.ts';
import type { Shadow, Wardrobe } from './shade.ts';

/** 한 화면에 함께 보일 수 있는 차의 수. 이웃한 자리는 11m 넘게 떨어져 있다 */
export const SHELLS = 4;
/** 두 차의 가운데에서 이만큼 안에서는 등불을 나눠 맡는다, m */
const HANDOVER = 2.5;

/** 옆 차의 등은 이만큼만 켠다. 주인공 곁의 차가 화면에서 가장 밝다 */
const ASIDE = 0.35;
/** 주인공에게서 떨어진 차의 밝기. 자리를 넘겨받는 거리(두 차의 가운데) 안에서는 1이다 */
export function brightness(away: number): number {
  const f = Math.min(1, Math.max(0, (Math.abs(away) - 5.5) / 3.5));
  return 1 - (1 - ASIDE) * f * f * (3 - 2 * f);
}

/** 굴뚝의 김. at은 장면이 도는 동안 옮긴다 */
export interface Smoke {
  readonly at: Vector3;
  readonly shown: UniformNode<'float', number>;
}

/** 서 있는 차 한 대 */
export interface Van {
  readonly x: number;
  readonly livery: Livery;
}

/** 문이 열릴 차와, 그 차가 주인공의 등을 맡는 정도(0..1) */
export interface Focus {
  readonly x: number;
  readonly share: number;
}

/**
 * 문이 열리는 차는 한 대뿐이라 가장 가까운 차의 자리로 옮겨 다닌다.
 * 두 차의 가운데에서는 share가 0이다: 옮기는 순간 두 차 모두 닫힌 차의 등으로만 빛나 바뀐 것이 보이지 않는다
 */
export function nearest(vans: readonly number[], at: number): Focus | undefined {
  const [first, second] = [...vans].sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
  if (first === undefined) return undefined;
  if (second === undefined) return { x: first, share: 1 };
  const lead = (Math.abs(second - at) - Math.abs(first - at)) / 2;
  const f = Math.min(1, lead / HANDOVER);
  return { x: first, share: f * f * (3 - 2 * f) };
}

/**
 * 껍질마다 맡는 자리. 번호를 껍질 수로 나눈 나머지가 같은 자리 중 가까운 것을 맡으므로,
 * 껍질은 언제나 화면 밖에서 자리를 바꾼다
 */
export function posts(sites: readonly number[], shells: number, at: number): (number | undefined)[] {
  return Array.from({ length: shells }, (_, shell) =>
    sites
      .filter((_, i) => i % shells === shell)
      .reduce<number | undefined>(
        (best, x) => (best === undefined || Math.abs(x - at) < Math.abs(best - at) ? x : best),
        undefined,
      ),
  );
}

/** 주인공이 드나드는 차 */
export interface Visit {
  readonly x: number;
  readonly layout: readonly Seat[];
  /** 꾸미는 중이면 들었거나 가리킨 것 */
  readonly hand?: Hand | undefined;
}

/** 길에 선 차들 */
export class Fleet {
  readonly camper: Camper;
  readonly #shells: readonly Shell[];
  readonly #smokes: readonly Smoke[];
  /** 차가 설 수 있는 x. 왼쪽부터 */
  readonly #sites: readonly number[];
  #vans: ReadonlyMap<number, Livery> = new Map();
  #lodgers: ReadonlyMap<number, readonly Shadow[]> = new Map();
  #wardrobe: Wardrobe = { sheets: new Uint8Array(), palettes: new Uint8Array() };
  /** 차마다 마지막으로 입은 겉모습 */
  readonly #worn = new Map<Dress, string>();

  constructor(camper: Camper, shells: readonly Shell[], smokes: readonly Smoke[], sites: readonly number[]) {
    this.camper = camper;
    this.#shells = shells;
    this.#smokes = smokes;
    this.#sites = [...new Set(sites)].sort((a, b) => a - b);
  }

  get objects(): Object3D[] {
    return [this.camper.object, ...this.#shells.map(({ object }) => object)];
  }

  /** 지금 서 있는 차들. 한 자리에 여럿이면 먼저 온 차가 보인다 */
  park(vans: Iterable<Van>): void {
    const parked = new Map<number, Livery>();
    for (const { x, livery } of vans) if (!parked.has(x)) parked.set(x, livery);
    this.#vans = parked;
  }

  #dress({ dress }: { readonly dress: Dress }, at: number | undefined): void {
    const livery = at === undefined ? undefined : this.#vans.get(at);
    if (!livery) return;
    const code = `${livery.make}/${paintCode(livery.paint)}/${exteriorCode(livery.exterior)}/${livery.box}`;
    if (this.#worn.get(dress) === code) return;
    this.#worn.set(dress, code);
    dress(livery);
  }

  /** 차 안에 있는 사람들이 창에 비친다. 열쇠는 차가 선 x. show보다 먼저 부른다 */
  lodge(shadows: ReadonlyMap<number, readonly Shadow[]>, wardrobe: Wardrobe): void {
    this.#lodgers = shadows;
    this.#wardrobe = wardrobe;
  }

  #shade({ shade }: { readonly shade: Shade }, at: number | undefined): void {
    shade((at === undefined ? undefined : this.#lodgers.get(at)) ?? [], this.#wardrobe);
  }

  /** 달려온 거리, m. 서 있으면 비운다 */
  drive(metres: number | undefined): void {
    this.camper.drive(metres);
  }

  /** at은 주인공의 x. home은 밖이면 비운다: 닫힌 차의 가구는 보이지 않는다 */
  show(at: number, within: number, home?: Visit): void {
    const focus = home === undefined ? nearest([...this.#vans.keys()], at) : { x: home.x, share: 1 };
    const { camper } = this;
    if (home) camper.furnish(home.layout, home.hand);
    camper.object.visible = focus !== undefined;
    camper.object.position.x = focus?.x ?? 0;
    for (const lamp of camper.lamps) lamp.share = focus?.share ?? 0;
    this.#dress(camper, focus?.x);
    this.#shade(camper, focus?.x);
    camper.open(within);
    if (focus) {
      LIT.room.low.copy(camper.room.min).add(camper.object.position);
      LIT.room.high.copy(camper.room.max).add(camper.object.position);
    } else {
      LIT.room.low.set(0, -1000, 0);
      LIT.room.high.set(0, -1000, 0);
    }
    posts(this.#sites, this.#shells.length, at).forEach((x, i) => {
      const [shell, smoke] = [this.#shells[i], this.#smokes[i]];
      if (!shell || !smoke) return;
      const here = x !== undefined && this.#vans.has(x);
      const open = here && x === focus?.x;
      shell.object.position.x = x ?? 0;
      this.#dress(shell, x);
      this.#shade(shell, here && !open ? x : undefined);
      shell.body.visible = here && !open;
      const share = here ? 1 - (open ? focus.share : 0) : 0;
      const bright = x === undefined ? 0 : brightness(x - at);
      for (const lamp of shell.lamps) lamp.share = share * bright;
      glimmer(shell.body, 0.4 + 0.6 * bright);
      smoke.shown.value = here ? (open ? 1 - within : 1) : 0;
      smoke.at.set((x ?? 0) + CHIMNEY[0], CHIMNEY[1], CHIMNEY[2]);
    });
  }
}
