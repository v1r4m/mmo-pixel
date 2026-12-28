import { FIRST_HOME } from '@caravan/shared';
import type { Zone } from '../engine/framing.ts';
import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { Crowd, strangers } from '../entities/crowd.ts';
import type { Block, Ground, Hero } from '../entities/hero.ts';
import { pass, standing, stepped } from '../entities/hero.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import { DEFAULT_LOOKS } from '../looks/wardrobe.ts';
import { createCamper, HOME_SLOTS } from '../world/camper.ts';
import { floorplan } from '../world/furniture.ts';
import { createSign } from '../world/neon.ts';
import { createSkyline } from '../world/skyline.ts';
import { StageSet } from './set.ts';
import type { Stage, Tour } from './stage.ts';

const EIGHTH = Math.PI / 4;
const CAST = [{ look: 2, x: -1.15, y: 0, z: 1.95, way: 2, clip: 'idle' }] as const;

/** 차의 원점이 놓인 x */
const HOME_X = -0.7;
/** 난로 앞 */
const INDOORS = standing(-0.55, -1.5, 3 * EIGHTH, 17 / 32, 1);

const post = (x: number, z: number, r = 0.08): Block => ({
  left: x - r,
  right: x + r,
  back: z - r,
  front: z + r,
});
const STREET: Ground = {
  bounds: { left: -12, right: 9, back: -4.9, front: 4.8 },
  blocks: [
    // 차체와 앞머리. 뒤로는 돌아가지 못한다: 차에 가려 주인공이 보이지 않는다
    { left: -5.2, right: 4.05, back: -5.4, front: 0.04 },
    // 디딤판과 차양 기둥
    { left: -0.42, right: 0.42, back: 0, front: 0.34 },
    post(HOME_X - 1.81, 1.2),
    post(HOME_X + 1.81, 1.2),
    // 여관과 간판 기둥, 가로등
    { left: 6.9, right: 12, back: -6.2, front: -1.9 },
    post(7.5, -2.2),
    post(-7.3, -3),
  ],
};
/** 난간 앞. 시선을 들어 도시를 크게 보여 준다 */
const EDGE: Zone = {
  left: -12,
  right: -6.5,
  back: -5,
  front: -1.6,
  // 초점이 멀리 옮겨 간다. 좁게 섞으면 카메라가 사람보다 훨씬 빨리 달린다
  ease: 6.3,
  pitch: 6,
  lift: 3.5,
  toward: { x: -13.4, pull: 0.6 },
};

/** 캠핑카 견본: 도시가 보이는 공터에 세운 집 */
export async function createCamp(params: Params): Promise<Stage> {
  const set = await StageSet.load(
    ['asphalt', 'concrete', 'brick', 'corrugated', 'rust-plate', 'shutter'] as const,
    params,
    {
      y: 0,
      puddles: [
        { x: -2.2, z: 3, w: 3.4, d: 0.75 },
        { x: 4.6, z: 2.3, w: 1.7, d: 0.5 },
        // 난간 앞: 가로등과 도시의 불빛이 비친다
        { x: -7.6, z: -1.7, w: 2.3, d: 0.6 },
        { x: -11.6, z: -1.9, w: 2.4, d: 0.45 },
        { x: -16, z: -0.9, w: 2.8, d: 0.6 },
      ],
      drops: params.weather === 'rain' ? 0.95 : 0.12,
    },
  );
  set.floor('asphalt', 60, 21, 0, 0, 15.2);
  // 낭떠러지 끝의 턱과 난간
  set.put('concrete', 60, 0.4, 0.4, 0, 0, -5.2);
  for (let x = -21; x <= 12; x += 1.5) if (x !== -15) set.steel(0.07, 0.8, 0.07, [x, 0.8, -5.4]);
  // 한 칸은 무너졌다. 아래 가로대만 짧게 남았다
  for (const y of [0.8, 1.2]) {
    set.steel(5.2, 0.06, 0.06, [-19.1, y, -5.4]);
    set.steel(y > 1 ? 27.2 : 28.1, 0.06, 0.06, [y > 1 ? -0.4 : -0.85, y, -5.4]);
  }
  // 꺼진 지 오래된 배전함과 땅으로 내려가는 관
  set.put('rust-plate', 1.3, 1.15, 0.45, -19.6, 0.35, -4.75);
  set.put('concrete', 1.6, 0.35, 0.6, -19.6, 0, -4.7);
  set.steel(0.1, 1.9, 0.1, [-18.75, 0.95, -4.95]);

  // 오른쪽: 여관의 옆구리
  set.put('concrete', 5, 3, 4, 9.4, 0, -2.2);
  set.put('brick', 4.8, 5, 4, 9.5, 3, -2.4);
  set.put('concrete', 5.2, 0.25, 4, 9.4, 2.95, -2.05);
  set.put('corrugated', 2, 1.2, 1.4, 9.6, 8, -3);
  set.steel(0.12, 7.4, 0.12, [7.5, 3.9, -2.2]);
  set.put('shutter', 2.4, 2.4, 0.2, 9.6, 0, -2.1);
  // 벽을 타는 배관과 실외기
  set.steel(0.1, 5, 0.1, [8.75, 5.5, -2.3]);
  set.steel(1.6, 0.1, 0.1, [9.5, 4.1, -2.3]);
  set.put('rust-plate', 1, 0.7, 0.5, 9.7, 5.6, -1.95);
  set.steel(1.1, 0.06, 0.55, [9.7, 5.57, -2.2]);
  const sign = await createSign('inn', params.seed * 31, set.air.ambient);
  sign.object.position.set(7.9, 5, -1.9);
  set.scene.add(mirrored(sign.object));

  // 왼쪽: 아직 켜져 있는 가로등
  set.steel(0.12, 4.4, 0.12, [-7.3, 2.2, -3]);
  set.steel(1.3, 0.1, 0.24, [-6.8, 4.4, -3]);
  set.lamp(0x9fdcff, [0.7, 0.06, 0.16], [-6.6, 4.32, -2.95], new Lamp(0x5fb4e8, 30, 9), [-0.2, -1.25, 1.5]);

  // 앞을 가로지르는 전봇대와 전선. 기둥은 카메라에 가까워 난간 구역에서는 시차로 화면을 벗어난다
  set.front('concrete', 0.5, 14, 0.4, -5.9, -0.2, 9);
  set.wire(48, [-1, 8.3, 2.4], 1.25);
  set.wire(48, [-1, 8, 2.4], 1.45);

  const camper = await createCamper();
  camper.object.position.set(HOME_X, 0, 0);
  set.scene.add(mirrored(camper.object));
  const [cx, cy, cz] = camper.chimney;
  set.steam([cx - 0.7, cy, cz], 0.5, 0.8, camper.shown);
  const { min: low, max: high } = camper.room.clone().translate(camper.object.position);
  set.shelter({ low, high, opened: camper.gone });
  set.scene.add(mirrored(await createSkyline(set.air.now)));

  const bank = new LookBank(8 + params.crowd);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  await Promise.all(worn.map(({ ready }) => ready));
  const cast = CAST.flatMap(({ look, x, y, z, way, clip }): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const crowd = new Crowd(bank, strangers(params.crowd, params.seed), STREET, params.seed);
  await crowd.ready;
  const everyone = [...cast, ...crowd.people];
  const people = new People(bank, everyone.length);
  set.scene.add(mirrored(people.object));
  const stage = await set.finish({ x: 0, y: 3.1, z: 0 }, -2, (t) => {
    sign.update(t);
    crowd.update(t);
    people.update(everyone);
  });
  if (stage.lamps) camper.wire([...set.air.ambient, ...stage.lamps.fixed(HOME_SLOTS)]);
  const [resident] = cast;
  const home = floorplan(FIRST_HOME, HOME_X);
  const { hero: spot, inside } = params;
  const start: Hero = spot
    ? {
        ...standing(spot.x, spot.z, spot.way * EIGHTH, inside * home.door.floor, inside),
        clip: spot.clip,
        phase: ((params.frozenAt ?? 0) * 1.25) % 1,
      }
    : inside === 1
      ? INDOORS
      : inside > 0
        ? {
            // 문을 지나는 한순간
            ...standing(home.door.x, home.door.outside, 6 * EIGHTH),
            ...pass(inside, home.door),
            phase: stepped(0, 'walk', inside * (home.door.outside - home.door.inside)),
          }
        : standing(-1.15, 1.95, 2 * EIGHTH);
  const tour: Tour = {
    start,
    place: { street: STREET, home },
    usual: { pitch: 10, lift: 3.1, toward: { x: 0, pull: 0.6 } },
    zones: [EDGE],
    indoors: { pitch: 15, lift: 1.42, toward: { x: -1, pull: 0.75 } },
    show(hero) {
      camper.open(hero.within);
      const { x, y, z, heading, clip, phase } = hero;
      if (resident) Object.assign(resident, { x, y, z, heading, clip, phase });
    },
  };
  // 밤에는 달이 화면에 없다. 까닭 없는 빛줄기로 보이지 않게 긋지 않는다
  const night = params.hour >= 20 || params.hour < 5;
  const fog = stage.fog && { ...stage.fog, rays: night ? 0 : 1 };
  return { ...stage, ...(fog && { fog }), pitch: 10, walk: tour };
}
