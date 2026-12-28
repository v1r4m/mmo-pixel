import { FIRST_HOME, floorplan, ONLY_HOME } from '@caravan/shared';
import type { Framing, Zone } from '../engine/framing.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import type { Ground, Hero, Home as House } from '../entities/hero.ts';
import { pass, standing, stepped } from '../entities/hero.ts';
import type { Camper } from '../world/camper.ts';
import { createCamper, HOME_SLOTS } from '../world/camper.ts';
import type { StageSet } from './set.ts';
import type { Stage, Tour } from './stage.ts';

export const EIGHTH = Math.PI / 4;

export interface Home {
  readonly camper: Camper;
  readonly plan: House;
  readonly x: number;
  /** 장면을 마친 뒤 부른다: 방의 재질을 방의 등에만 잇는다 */
  wire(stage: Stage): void;
}

/** 캠핑카를 세운다. 문이 있는 옆면이 z 0이다 */
export async function parkHome<Id extends string>(set: StageSet<Id>, x: number): Promise<Home> {
  const camper = await createCamper();
  camper.object.position.set(x, 0, 0);
  set.scene.add(mirrored(camper.object));
  const [cx, cy, cz] = camper.chimney;
  set.steam([cx + x, cy, cz], 0.5, 0.8, camper.shown);
  const { min: low, max: high } = camper.room.clone().translate(camper.object.position);
  set.shelter({ low, high, opened: camper.gone });
  return {
    camper,
    plan: { id: ONLY_HOME, ...floorplan(FIRST_HOME, x) },
    x,
    wire({ lamps }) {
      if (lamps) camper.wire([...set.air.ambient, ...lamps.fixed(HOME_SLOTS)]);
    },
  };
}

interface Walkabout {
  readonly street: Ground;
  readonly usual: Framing;
  readonly zones: readonly Zone[];
  /** 주소에 자리를 적지 않았을 때 서는 곳 */
  readonly start: Hero;
  /** 주인공의 자세를 그림에 옮긴다 */
  show(hero: Hero): void;
}

/** 집을 드나들며 걷는 장면 */
export function tourFrom({ camper, plan, x }: Home, params: Params, about: Walkabout): Tour {
  const { hero: spot, inside } = params;
  const { door } = plan;
  const from = (): Hero => {
    if (spot)
      return {
        ...standing(
          spot.x,
          spot.z,
          spot.way * EIGHTH,
          inside * door.floor,
          inside,
          inside > 0 ? ONLY_HOME : '',
        ),
        clip: spot.clip,
        phase: ((params.frozenAt ?? 0) * 1.25) % 1,
      };
    // 난로 앞
    if (inside === 1) return standing(x + 0.15, -1.5, 3 * EIGHTH, 17 / 32, 1, ONLY_HOME);
    if (inside === 0) return about.start;
    // 문을 지나는 한순간
    return {
      ...standing(door.x, door.outside, 6 * EIGHTH),
      ...pass(inside, door),
      home: ONLY_HOME,
      phase: stepped(0, 'walk', inside * (door.outside - door.inside)),
    };
  };
  return {
    start: from(),
    place: { street: about.street, homes: [plan] },
    usual: about.usual,
    zones: about.zones,
    indoors: { pitch: 15, lift: 1.42, toward: { x: x - 0.3, pull: 0.75 } },
    show(hero) {
      camper.open(hero.within);
      about.show(hero);
    },
  };
}
