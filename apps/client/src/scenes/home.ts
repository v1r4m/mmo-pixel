import { FIRST_HOME } from '@caravan/shared';
import type { Framing, Zone } from '../engine/framing.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import type { Block, Ground, Hero, Place } from '../entities/hero.ts';
import { pass, standing, stepped } from '../entities/hero.ts';
import type { Camper } from '../world/camper.ts';
import { createCamper, HOME_SLOTS } from '../world/camper.ts';
import { floorplan } from '../world/furniture.ts';
import type { StageSet } from './set.ts';
import type { Stage, Tour } from './stage.ts';

export const EIGHTH = Math.PI / 4;

/** 가는 기둥의 자리 */
export const post = (x: number, z: number, r = 0.08): Block => ({
  left: x - r,
  right: x + r,
  back: z - r,
  front: z + r,
});

/** 세워 둔 집이 길에서 차지하는 자리. x는 차의 원점 */
export const homeBlocks = (x: number): readonly Block[] => [
  // 차체와 앞머리. 뒤로는 돌아가지 못한다: 차에 가려 주인공이 보이지 않는다
  { left: x - 4.5, right: x + 4.75, back: -5.4, front: 0.04 },
  // 디딤판과 차양 기둥
  { left: x + 0.28, right: x + 1.12, back: 0, front: 0.34 },
  post(x - 1.81, 1.2),
  post(x + 1.81, 1.2),
];

export interface Home {
  readonly camper: Camper;
  readonly plan: NonNullable<Place['home']>;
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
    plan: floorplan(FIRST_HOME, x),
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
        ...standing(spot.x, spot.z, spot.way * EIGHTH, inside * door.floor, inside),
        clip: spot.clip,
        phase: ((params.frozenAt ?? 0) * 1.25) % 1,
      };
    // 난로 앞
    if (inside === 1) return standing(x + 0.15, -1.5, 3 * EIGHTH, 17 / 32, 1);
    if (inside === 0) return about.start;
    // 문을 지나는 한순간
    return {
      ...standing(door.x, door.outside, 6 * EIGHTH),
      ...pass(inside, door),
      phase: stepped(0, 'walk', inside * (door.outside - door.inside)),
    };
  };
  return {
    start: from(),
    place: { street: about.street, home: plan },
    usual: about.usual,
    zones: about.zones,
    indoors: { pitch: 15, lift: 1.42, toward: { x: x - 0.3, pull: 0.75 } },
    show(hero) {
      camper.open(hero.within);
      about.show(hero);
    },
  };
}
