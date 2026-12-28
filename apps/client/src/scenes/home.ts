import type { Perch, Place, Seat } from '@caravan/shared';
import { FIRST_HOME, floorplan, isRest, ONLY_HOME, settled } from '@caravan/shared';
import { uniform } from 'three/tsl';
import { Vector3 } from 'three/webgpu';
import type { Framing, Zone } from '../engine/framing.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import type { Hero } from '../entities/hero.ts';
import { pass, standing, stepped } from '../entities/hero.ts';
import { createCamper, createShells, HOME_SLOTS } from '../world/camper.ts';
import { Fleet, SHELLS } from '../world/fleet.ts';
import type { StageSet } from './set.ts';
import type { Draft, Stage, Tour } from './stage.ts';

export const EIGHTH = Math.PI / 4;

/** 차들을 세울 자리를 마련한다. 문이 있는 옆면이 z 0이고, 첫 자리가 장면의 얼굴이다 */
export async function parkFleet<Id extends string>(
  set: StageSet<Id>,
  sites: readonly number[],
): Promise<Fleet> {
  const count = Math.min(SHELLS, sites.length);
  const [camper, shells] = await Promise.all([createCamper(), createShells(count)]);
  const smokes = shells.map(() => ({ at: new Vector3(), shown: uniform(0) }));
  const face = [...sites].sort((a, b) => a - b).indexOf(sites[0] ?? 0) % count;
  smokes.forEach(({ at, shown }, i) => {
    set.steam(at, 0.5, 0.8 + ((i - face + count) % count) * 1.7, shown);
  });
  set.shelter(camper.gone);
  const fleet = new Fleet(camper, shells, smokes, sites);
  for (const object of fleet.objects) set.scene.add(mirrored(object));
  return fleet;
}

/** 장면을 마친 뒤 부른다: 방의 재질을 방의 등에만 잇는다 */
export function wireHome<Id extends string>(fleet: Fleet, set: StageSet<Id>, { lamps }: Stage): void {
  if (lamps) fleet.camper.wire([...set.air.ambient, ...lamps.fixed(HOME_SLOTS)]);
}

interface Walkabout {
  /** 혼자 걸을 때의 집 */
  readonly home: number;
  readonly place: Place;
  readonly usual: Framing;
  readonly zones: readonly Zone[];
  /** 주소에 자리를 적지 않았을 때 서는 곳 */
  readonly start: Hero;
  /** 이 열쇠의 차가 선 x */
  siteOf(key: string): number;
  /** 달려온 거리. 그림에서만 이만큼 앞에 있다 */
  shift?(): number;
  /** 이 열쇠의 차에 놓인 가구. 바뀌지 않는 동안은 같은 배열이다 */
  layoutOf(key: string): readonly Seat[];
  perches(home: string): readonly Perch[];
  /** 주인공의 자세를 그림에 옮긴다 */
  show(hero: Hero): void;
}

/** 집을 드나들며 걷는 장면 */
export function tourFrom(fleet: Fleet, params: Params, about: Walkabout): Tour {
  const { hero: spot, inside } = params;
  const { door } = floorplan(FIRST_HOME, about.home);
  const from = (): Hero => {
    if (spot) {
      const home = inside > 0 ? ONLY_HOME : '';
      const { x, z, way, clip } = spot;
      const up = standing(x, z, way * EIGHTH, inside * door.floor, inside, home);
      const far = (perch: Perch): number => Math.hypot(perch.x - x, perch.z - z);
      const [perch] = about
        .perches(home)
        .filter(({ rest }) => rest === clip)
        .sort((a, b) => far(a) - far(b));
      if (isRest(clip) && !perch) throw new Error(`hero: 그럴 자리가 없다 (${clip})`);
      const phase = ((params.frozenAt ?? 0) * 1.25) % 1;
      return { ...(perch ? settled(up, perch) : up), clip, phase };
    }
    // 난로 앞
    if (inside === 1) return standing(about.home + 0.15, -1.5, 3 * EIGHTH, 17 / 32, 1, ONLY_HOME);
    if (inside === 0) return about.start;
    // 문을 지나는 한순간
    return {
      ...standing(door.x, door.outside, 6 * EIGHTH),
      ...pass(inside, door),
      home: ONLY_HOME,
      phase: stepped(0, 'walk', inside * (door.outside - door.inside)),
    };
  };
  let draft: Draft | undefined;
  return {
    start: from(),
    place: about.place,
    usual: about.usual,
    zones: about.zones,
    perches: about.perches,
    indoors: ({ home }) => ({
      pitch: 15,
      lift: 1.42,
      toward: { x: about.siteOf(home) - 0.3, pull: 0.75 },
    }),
    arrange(preview) {
      draft = preview;
    },
    show(hero) {
      const { home } = hero;
      const shift = about.shift?.() ?? 0;
      fleet.show(
        hero.x + shift,
        hero.within,
        home
          ? { x: about.siteOf(home) + shift, layout: draft?.layout ?? about.layoutOf(home), hand: draft }
          : undefined,
      );
      about.show(hero);
    },
  };
}
