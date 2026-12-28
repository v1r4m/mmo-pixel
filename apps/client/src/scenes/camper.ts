import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import { DEFAULT_LOOKS } from '../looks/wardrobe.ts';
import { createCamper, HOME_SLOTS } from '../world/camper.ts';
import { createSign } from '../world/neon.ts';
import { createSkyline } from '../world/skyline.ts';
import { StageSet } from './set.ts';
import type { Stage } from './stage.ts';

const EIGHTH = Math.PI / 4;
const CAST = [{ look: 2, x: -1.15, y: 0, z: 1.95, way: 2, clip: 'idle' }] as const;

/** 난로 앞 */
const INDOORS = { x: -0.55, y: 17 / 32, z: -1.5, heading: 3 * EIGHTH };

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
      ],
      drops: params.weather === 'rain' ? 0.95 : 0.12,
    },
  );
  set.floor('asphalt', 60, 21, 0, 0, 15.2);
  // 낭떠러지 끝의 턱과 난간
  set.put('concrete', 40, 0.4, 0.4, 0, 0, -5.2);
  for (let x = -12; x <= 12; x += 1.5) set.steel(0.07, 0.8, 0.07, [x, 0.8, -5.4]);
  for (const y of [0.8, 1.2]) set.steel(26, 0.06, 0.06, [0, y, -5.4]);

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
  set.lamp(0x9fdcff, [0.7, 0.06, 0.16], [-6.6, 4.32, -2.95], new Lamp(0x5fb4e8, 20, 11), [0, -0.6, 0.6]);

  // 앞을 가로지르는 전봇대와 전선
  set.put('concrete', 0.4, 12, 0.4, -6.9, -0.2, 5.8);
  set.wire(30, [7, 8.3, 2.4], 1.25);
  set.wire(30, [7, 8, 2.4], 1.45);

  const camper = await createCamper();
  camper.object.position.set(-0.7, 0, 0);
  set.scene.add(mirrored(camper.object));
  const [cx, cy, cz] = camper.chimney;
  set.steam([cx - 0.7, cy, cz], 0.5, 0.8, camper.shown);
  const { min: low, max: high } = camper.room.clone().translate(camper.object.position);
  set.shelter({ low, high, opened: camper.gone });
  set.scene.add(mirrored(await createSkyline(set.air.now)));

  const bank = new LookBank(8);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  await Promise.all(worn.map(({ ready }) => ready));
  const cast = CAST.flatMap(({ look, x, y, z, way, clip }): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const people = new People(bank, cast.length);
  set.scene.add(mirrored(people.object));
  const stage = await set.finish({ x: 0, y: 3.1, z: 0 }, -2, (t) => {
    sign.update(t);
    cast.forEach((person, i) => {
      person.phase = t / 3.6 + i * 0.37;
    });
    people.update(cast);
  });
  if (stage.lamps) camper.wire([...set.air.ambient, ...stage.lamps.fixed(HOME_SLOTS)]);
  const [home] = cast;
  const street = home && { ...home };
  const open = (amount: number): void => {
    camper.open(amount);
    // 걸어 들어가는 동작은 M1-11에서 잇는다. 지금은 벽이 반쯤 사라졌을 때 자리를 바꾼다
    if (home && street) Object.assign(home, amount < 0.5 ? street : INDOORS);
  };
  return { ...stage, pitch: 10, room: { focus: { x: -1, y: 1.95, z: -1.5 }, pitch: 15, open } };
}
