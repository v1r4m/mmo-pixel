import { MARKET, ROAD } from '@caravan/content';
import type { Seat } from '@caravan/shared';
import {
  BARE,
  Camp,
  CHANNEL_SIZE,
  DEFAULT_LOOKS,
  exteriorCode,
  exteriorFrom,
  FIRST_EXTERIORS,
  FIRST_PAINTS,
  LOT,
  layoutCode,
  layoutFrom,
  ONLY_HOME,
  PLAIN,
  paintCode,
  paintFrom,
} from '@caravan/shared';
import type { Zone } from '../engine/framing.ts';
import { Lamp } from '../engine/lamps.ts';
import type { Params } from '../engine/params.ts';
import { mirrored } from '../engine/wet.ts';
import { Crowd, strangers } from '../entities/crowd.ts';
import { Guests } from '../entities/guests.ts';
import { standing } from '../entities/hero.ts';
import { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import { People } from '../looks/people.ts';
import type { Livery } from '../world/camper.ts';
import { MAKES } from '../world/camper.ts';
import { createDrone } from '../world/drone.ts';
import type { SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { Building } from '../world/parts.ts';
import type { Shadow } from '../world/shade.ts';
import { LODGERS, shadowOf } from '../world/shade.ts';
import { createSkyline } from '../world/skyline.ts';
import { EIGHTH, parkFleet, tourFrom, wireHome } from './home.ts';
import type { Skin } from './outskirts.ts';
import { buildOutskirts, OUTER_SIGNS } from './outskirts.ts';
import { buildRoad, LAP, ROAD_PUDDLES, ROAD_X } from './road.ts';
import { StageSet } from './set.ts';
import type { ParkedVan, Stage } from './stage.ts';

const { homeX: HOME_X, street: STREET, walkway: WALKWAY, start: START } = MARKET;
/** 깊어질수록 안개에 잠긴다. 앞쪽의 간판은 작은 것 하나뿐이다: 집이 먼저 보여야 한다 */
const SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['inn', 1.25, 4.65, -8.6],
  ['moon', 7.1, 4.62, -1.35],
  ['pharmacy', 3.6, 5.5, -11.9],
];
/** 첫 사람이 주인공이다 */
export const CAST = [
  { look: 2, x: START.x, y: 0, z: START.z, way: 7, clip: 'idle' },
  { look: 4, x: 4.3, y: 0, z: -4.8, way: 2, clip: 'walk' },
  { look: 1, x: 8.7, y: 0.16, z: -0.4, way: 3, clip: 'idle' },
  { look: 0, x: 4.5, y: 0, z: -11.5, way: 6, clip: 'walk' },
] as const;

/** 골목으로 들어서면 더 내려다보아 물에 비친 간판이 화면을 채운다 */
const ALLEY: Zone = {
  left: 1.5,
  right: 5.6,
  back: -16,
  front: -3.5,
  ease: 4.5,
  pitch: 13,
  lift: 2.7,
  toward: { x: 3.7, pull: 0.7 },
};

/** 녹과 창 안의 살림은 주인의 이름이 정한다: 다시 들어와도 같은 차다. 이름이 없으면 첫 차 */
const makeOf = (owner: string): number =>
  [...owner].reduce((sum, letter) => (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973, 0) % MAKES;
const liveryOf = ({ owner, spot, paint, exterior, box }: ParkedVan): Livery => ({
  make: makeOf(owner),
  paint: paintFrom(paint) ?? PLAIN,
  exterior: exteriorFrom(exterior) ?? BARE,
  box: spot === LOT ? undefined : box !== '',
});
/** 달리는 차: 어닝과 마당은 접어 싣는다 */
const folded = (livery: Livery): Livery => ({
  ...livery,
  exterior: { ...livery.exterior, awning: 0, yard: [0, 0] },
  box: undefined,
});
/** 주차장의 문이 달린 차. 누구의 것도 아니라 마당은 비어 있다 */
const LOT_VAN: Livery = { make: 2, paint: FIRST_PAINTS[2] ?? PLAIN, exterior: BARE };

/** 캠프가 늘어선 길: 카메라가 시장을 놓아주고 주인공을 따라간다 */
const outside = (left: number, right: number): Zone => ({
  ...{ left, right, back: -20, front: 10, ease: 10 },
  ...{ pitch: 10, lift: 3.1, toward: { x: 0, pull: 0 } },
});

/** 이름난 장소: 잠긴 시장 어귀. 마른 길가에 집을 세우면 물에 잠긴 골목이 옆으로 열린다 */
export async function createMarket(params: Params): Promise<Stage> {
  const rain = params.weather === 'rain';
  const set = await StageSet.load(
    [
      'asphalt',
      'lane',
      'paver',
      'concrete',
      'brick',
      'wood',
      'glass',
      'shutter',
      'wall-tile',
      'corrugated',
      'rust-plate',
      'tread-plate',
      'tarp',
    ] as const,
    params,
    {
      y: 0,
      puddles: [
        // 골목을 채운 물. 앞 끝이 집 앞까지 흘러나왔다
        { x: 3.7, z: -8.2, w: 4.2, d: 9 },
        // 비가 그치면 길의 웅덩이는 줄어든다
        ...[
          { x: 3.1, z: 2.5, w: 2.6, d: 0.7 },
          { x: -5.6, z: 3, w: 3.2, d: 0.7 },
          { x: 8.3, z: 3.1, w: 1.9, d: 0.45 },
          { x: -26, z: 2.8, w: 3.4, d: 0.75, along: { every: 8.7, from: -90, to: -13 } },
          { x: 27, z: 2.6, w: 3.4, d: 0.75, along: { every: 8.7, from: 13, to: 96 } },
          // 난간 앞: 가로등과 도시의 불빛이 비친다
          { x: -21, z: -3.6, w: 2.6, d: 0.6, along: { every: 22, from: -90, to: -16 } },
          { x: 31, z: -3.6, w: 2.6, d: 0.6, along: { every: 22, from: 20, to: 96 } },
          ...ROAD_PUDDLES,
        ].map((p) => (rain ? p : { ...p, w: p.w * 0.7, d: p.d * 0.7 })),
      ],
      drops: rain ? 0.95 : 0.02,
    },
  );
  set.floor('asphalt', 60, 44, 0, 0, 15.2);
  build(set, params.seed);
  await set.raise(town(params.seed));

  await buildOutskirts(set, params.seed);
  const road = await buildRoad(set, params.seed, params.hour > 7 && params.hour < 17 ? 0.15 : 1);

  const fleet = await parkFleet(set, [...MARKET.camps, MARKET.lot, ROAD_X]);
  const skyline = mirrored(await createSkyline(set.air.now));
  set.scene.add(skyline);
  const drone = await createDrone({ at: { x: 2, y: 6.2, z: -4.2 }, reach: 14, speed: 1.6, rest: 6 });
  set.scene.add(mirrored(drone.object));

  const signs = await Promise.all(
    [...SIGNS, ...OUTER_SIGNS].map(async ([id, x, y, z], i) => {
      const sign = await createSign(id, params.seed * 31 + i, set.air.ambient);
      sign.object.position.set(x, y, z);
      set.scene.add(mirrored(sign.object));
      return sign;
    }),
  );
  for (const { look, x, z } of CAST)
    if (look === 4) set.light(new Lamp(0x2fd8e0, 0.5, 1.8), [x, 0.3, z + 0.12]);

  const bank = new LookBank(8 + CHANNEL_SIZE + params.crowd);
  const worn = DEFAULT_LOOKS.map((look) => bank.wear(look));
  await Promise.all(worn.map(({ ready }) => ready));
  const cast = CAST.flatMap(({ look, x, y, z, way, clip }): Person[] => {
    const seat = worn[look]?.worn;
    return seat ? [{ worn: seat, x, y, z, heading: way * EIGHTH, clip, phase: 0 }] : [];
  });
  const crowd = new Crowd(bank, strangers(params.crowd, params.seed), STREET, params.seed);
  await crowd.ready;
  const [hero, ...others] = cast;
  const locals = [...cast, ...crowd.people];
  const guests = new Guests(bank);
  /** 주인공이 있는 차 */
  let inside = '';
  const people = new People(bank, locals.length + CHANNEL_SIZE);
  set.scene.add(mirrored(people.object));
  const stage = await set.finish({ x: 0, y: 3.2, z: 0 }, -2, (t) => {
    for (const sign of [...signs, ...road.signs]) sign.update(t);
    drone.update(t);
    others.forEach((person, i) => {
      person.phase = t / (person.clip === 'walk' ? 1 : 3.6) + i * 0.37;
    });
    crowd.update(t);
    const visitors = guests.people(inside);
    people.update([...locals, ...(run ? visitors.map((one) => ({ ...one, x: one.x + run })) : visitors)]);
  });
  wireHome(fleet, set, stage);
  let riding = false;
  /** 길에서 달려온 거리. 차와 사람과 카메라가 함께 이만큼 앞에 있다 */
  let run = 0;
  const slide = (metres: number): number => {
    run = riding ? metres % LAP : 0;
    // 판은 시장의 길이만큼만 넓다
    skyline.position.x = riding ? ROAD_X + run : 0;
    road.drive(riding ? run : undefined);
    fleet.drive(riding ? run : undefined);
    settle();
    return run;
  };
  let camp = new Camp(MARKET);
  const ride = (on: boolean): void => {
    if (on === riding) return;
    riding = on;
    camp = new Camp(on ? ROAD : MARKET);
    slide(0);
  };
  const spots = new Map<string, ParkedVan>();
  const siteOf = (spot: number): number => camp.xOf(spot) + run;
  const park = (campers: Iterable<readonly [string, ParkedVan]>): void => {
    // 상태의 목록은 한 번만 읽을 수 있다
    spots.clear();
    for (const [key, camper] of campers) spots.set(key, camper);
    settle();
  };
  /** 차마다 설 자리에 놓는다. 달리는 동안에는 자리가 계속 바뀐다 */
  const settle = (): void => {
    // 주차장의 차는 누구의 것도 아닌 문이라 늘 서 있다
    fleet.park([
      { x: MARKET.lot, livery: LOT_VAN },
      ...Array.from(spots.values(), (van) => ({
        x: siteOf(van.spot),
        livery: riding ? folded(liveryOf(van)) : liveryOf(van),
      })),
    ]);
  };
  ride(params.riding);
  /** 마지막으로 읽은 배치. 화면을 그릴 때마다 묻는다 */
  let read: { code: string; layout: readonly Seat[] } | undefined;
  const layoutOf = (key: string): readonly Seat[] => {
    const code = spots.get(key)?.layout;
    if (code === undefined) return params.layout;
    if (read?.code !== code) read = { code, layout: layoutFrom(code) };
    return read.layout;
  };
  const mine = layoutCode(params.layout.map((seat, i) => ({ id: i + 1, ...seat })));
  // 혼자일 때 서 있는 차들
  const alone = Array.from(
    { length: params.camps },
    (_, spot) =>
      [
        spot ? `${ONLY_HOME}${spot}` : ONLY_HOME,
        {
          spot,
          access: 0,
          owner: spot ? `${spot}` : '',
          box: spot % 2 ? 'lamp:1' : '',
          layout: mine,
          paint: paintCode(spot ? (FIRST_PAINTS[spot % FIRST_PAINTS.length] ?? PLAIN) : params.paint),
          exterior: exteriorCode(
            spot ? (FIRST_EXTERIORS[spot % FIRST_EXTERIORS.length] ?? BARE) : params.exterior,
          ),
        },
      ] as const,
  );
  camp.update(alone);
  park(alone);
  const lodge = (lodgers: Iterable<readonly [home: string, person: Person]>): void => {
    const shadows = new Map<number, Shadow[]>();
    for (const [home, person] of lodgers) {
      const spot = spots.get(home)?.spot;
      if (spot === undefined) continue;
      const at = camp.xOf(spot);
      shadows.set(at, [...(shadows.get(at) ?? []), shadowOf(person, at)]);
    }
    fleet.lodge(shadows, bank.pixels);
  };
  if (params.lodgers)
    lodge(
      alone.flatMap(([key, { spot }]) =>
        Array.from({ length: params.lodgers }, (_, i) => LODGERS[(spot + i) % LODGERS.length]).flatMap(
          (one) => {
            const seat = worn[(one?.look ?? 0) % worn.length]?.worn;
            if (!one || !seat) return [];
            const { x, z, heading, clip } = one;
            const phase = ((params.frozenAt ?? 0) + spot * 0.3) % 1;
            const person = { worn: seat, x: camp.xOf(spot) + x, y: 0, z, heading, clip, phase };
            return [[key, person] as const];
          },
        ),
      ),
    );
  const walk = tourFrom(fleet, params, {
    home: params.riding ? ROAD_X : HOME_X,
    place: camp.placeFor({ home: '', own: ONLY_HOME, barred: '', mates: '' }),
    siteOf: (key) => camp.xOf(spots.get(key)?.spot ?? 0),
    shift: () => run,
    layoutOf,
    perches: (key) => camp.perches(key),
    usual: { pitch: 10, lift: 3.15, toward: { x: 0, pull: 0.65 } },
    zones: [ALLEY, outside(-100, -20), outside(21.5, 100)],
    start: standing(CAST[0].x, CAST[0].z, CAST[0].way * EIGHTH),
    show({ x, y, z, heading, clip, phase, home }) {
      inside = home;
      if (hero) Object.assign(hero, { x: x + run, y, z, heading, clip, phase });
    },
  });
  // 해가 낮게 비칠 때만 빛줄기를 긋는다. 흐린 낮과 달 없는 밤에는 까닭 없는 빛이 된다
  const low = (params.hour >= 5 && params.hour < 8) || (params.hour >= 17 && params.hour < 20);
  const fog = stage.fog && { ...stage.fog, rays: low ? (rain ? 0.4 : 1) : 0 };
  return {
    ...stage,
    ...(fog && { fog }),
    pitch: 10,
    walk: {
      ...walk,
      ride,
      slide,
      park,
      zone: 'neon-shallows',
      async dress(look) {
        const { worn, ready } = bank.wear(look);
        await ready;
        if (hero) hero.worn = worn;
      },
      meet(others, dt, t) {
        guests.update(others, dt, t);
        lodge(guests.lodgers);
      },
    },
  };
}

/** 골목 둘레의 건물들. 왼쪽부터 안쪽으로 */
function town(seed: number): Building<Skin> {
  const b = new Building<Skin>(seed * 211);
  // 집 뒤 왼쪽: 무너진 벽돌집
  b.block('brick', 4.4, 4.6, 4, -10.6, 0, -5.4);
  b.ruin('brick', 'wood', [4.4, 2.6, 4], [-10.6, 4.6, -5.4], { side: 'right', w: 2.5, h: 2.2 });
  b.window('concrete', 'window-dark', -10.7, 3.1, -5.4);
  b.tank('wood', 0.65, 1.2, [-12.05, 7.35, -7], 0.5);
  // 집 바로 뒤: 낮은 옥상. 지붕 위로 하늘이 열린다
  b.block('wall-tile', 4.6, 4.1, 4, -6, 0, -5.9);
  b.block('concrete', 4.8, 0.25, 4.2, -6, 4.1, -5.75);
  b.railing(-8.2, -3.8, 4.35, -5.85, 2);
  b.hut('wall-tile', 1.6, 2.3, [-7.1, 4.35, -7.6], 'door-red');
  b.blower('rust-plate', [-5, 4.35, -7], 1, 0.6);
  // 골목 모퉁이의 살림집
  b.block('concrete', 3.9, 7.2, 3.6, -1.65, 0, -5.4);
  b.parapet('concrete', -3.6, 0.3, 7.2, -5.4, 0.5, 1.5);
  b.window('concrete', 'window-lit', -2.75, 4.9, -5.4);
  b.window('concrete', 'window-blind', -1.3, 4.9, -5.4);
  b.ac(-0.3, 5.05, -5.4, 0.7);
  b.ac(-0.3, 3.5, -5.4, 0.7, 'ac-old', true);
  b.pipe('rust-plate', 0.07, [
    [0.15, 6.6, -5.3],
    [0.15, 0.2, -5.3],
  ]);
  b.antenna(1.8, [-2.8, 7.2, -7]);
  // 왼쪽 둘째: 여관
  b.block('brick', 5, 9.4, 4, -0.6, 0, -9.2);
  b.coping('concrete', -3, 1.9, 9.4, -9.2);
  b.window('concrete', 'window-lit', -0.4, 7.6, -9.2);
  b.tank('corrugated', 0.7, 1.2, [-0.6, 9.5, -11], 0.8);
  // 왼쪽 셋째
  b.block('corrugated', 5, 8, 4, 0.5, 0, -15.1);
  b.scaffold(2.6, 1.8, [1.4, 8, -15.6], 'rust-plate');
  // 골목 끝을 막은 덩어리. 원경판(BACKDROP_Z)보다 앞이어야 보인다
  b.block('brick', 5.2, 5.4, 1.8, 2.6, 0, -20.6);
  b.coping('concrete', 0, 5.2, 5.4, -20.6);
  b.window('concrete', 'window-lit', 3.1, 0.9, -20.6);
  b.hut('corrugated', 1.7, 2.3, [3.4, 5.5, -21.2]);
  b.block('rust-plate', 4, 8, 1.8, 7.2, 0, -20.4);
  b.window('concrete', 'window-blind', 5.75, 5.6, -20.4);
  b.window('concrete', 'window-lit', 5.75, 3.4, -20.4);
  b.railing(5.2, 9.2, 8, -20.5);
  b.chimney(2.4, [6, 8, -21.3], 0.24);

  // 오른쪽 앞: 찻집
  b.block('wall-tile', 0.9, 3, 4, 6.2, 0.16, -1.4);
  b.block('wall-tile', 1.6, 3, 4, 10.8, 0.16, -1.4);
  b.block('concrete', 6, 0.28, 4.2, 8.7, 3.1, -1.2);
  b.block('wood', 5.7, 2.9, 3.8, 8.7, 3.38, -1.5);
  b.canopy('tarp', 3.4, [8.4, 2.95, -1.25], 1.15);
  b.window('concrete', 'window-blind', 9.1, 4.2, -1.5);
  b.ac(10.5, 4.3, -1.5, 0.6);
  b.coping('concrete', 5.8, 11.6, 6.28, -1.5);
  b.railing(6, 11.4, 6.45, -1.7);
  b.blower('corrugated', [8.2, 6.3, -3.4]);
  b.pipe('rust-plate', 0.07, [
    [6, 6, -1.4],
    [6, 0.16, -1.4],
  ]);
  // 오른쪽 둘째: 비상계단이 걸린 높은 집
  b.block('corrugated', 4.6, 10.2, 4, 8.1, 0, -6.4);
  b.escape('tread-plate', 6.1, 9.2, [7, 9.2], -6.4);
  b.window('concrete', 'window-lit', 7.1, 7.4, -6.4);
  b.antenna(1.6, [7.6, 10.2, -8]);
  // 오른쪽 셋째
  b.block('concrete', 5, 7.4, 4, 7.75, 0, -11);
  b.duct('rust-plate', 0.42, [
    [5.5, 7, -10.8],
    [5.5, 3.2, -10.8],
  ]);
  b.window('concrete', 'window-boarded', 6.9, 2.6, -11);

  // 양 끝: 길을 끝까지 걸어도 빈 땅이 보이지 않는다
  b.block('concrete', 9, 3.4, 4, -17.6, 0, -6.2);
  b.parapet('concrete', -22, -13.1, 3.4, -6.2, 0.4, 1.4);
  b.block('corrugated', 8, 5.6, 4, 15.8, 0, -2.4);
  b.window('concrete', 'window-dark', 13.6, 3, -2.4);

  // 두 건물 사이의 구름다리
  b.block('tread-plate', 4.4, 0.1, 1, 3.9, 5.4, -12);
  b.railing(1.9, 5.9, 5.5, -12.05, 3);
  b.railing(1.9, 5.9, 5.5, -12.95);
  return b;
}

/** 길에 놓인 것들: 널다리, 등, 전봇대와 전선 */
function build(set: StageSet<Skin | 'asphalt' | 'paver' | 'glass'>, seed: number): void {
  set.put('paver', 7, 0.16, 3, 9.2, 0, 0.5);
  set.put('glass', 3.5, 2.7, 0.2, 8.4, 0.16, -1.6);
  // 물 위의 널다리. 한 장은 가라앉고 한 장은 떠내려갔다
  for (let i = 0; i < 11; i++) {
    const z = -0.95 - i * 0.68;
    if (i === 6) continue;
    const x = WALKWAY + (((seed + i * 7) % 5) - 2) * 0.035;
    set.put('wood', 1.5, 0.07, 0.6, x, i === 5 ? 0.03 : 0.1, z);
    // 가라앉은 널에는 받침이 없다
    if (i !== 5) for (const side of [-0.5, 0.5]) set.put('concrete', 0.2, 0.1, 0.42, x + side, 0, z - 0.09);
  }
  // 골목 어귀의 등과 기둥
  set.steel(0.1, 4, 0.1, [5.35, 2, 0.2]);
  set.steel(0.26, 0.1, 0.26, [5.35, 0.05, 0.28]);
  set.steel(0.7, 0.08, 0.2, [5.05, 3.98, 0.22]);
  set.lamp(0xffd0a0, [0.4, 0.07, 0.16], [4.85, 3.9, 0.24], new Lamp(0xffb070, 12, 7), [-0.2, -0.6, 0.5]);
  // 찻집
  set.lamp(0xffb35c, [0.5, 0.08, 0.2], [8.4, 2.5, -1], new Lamp(0xffa04a, 11, 7), [0, -0.3, 0.5]);
  // 골목 안의 갓등. 빛은 간판이 맡는다: 화면에 켤 수 있는 등은 12개다
  set.steel(0.44, 0.07, 0.3, [5.6, 2.97, -13.6]);
  set.lamp(0xffd0a0, [0.28, 0.07, 0.18], [5.6, 2.9, -13.6]);
  // 앞 실루엣: 왼쪽 기둥과 오른쪽 아래의 난간
  for (const y of [0.5, 0.98]) set.steel(8, 0.07, 0.07, [9.4, y, 6.2]);
  for (const x of [5.45, 6.9, 8.35, 9.8, 11.25]) set.steel(0.09, 1.2, 0.09, [x, 0.42, 6.2]);
  set.front('concrete', 0.42, 13, 0.4, -7.55, -0.2, 6);
  set.steel(1.6, 0.1, 0.1, [-7.55, 8.7, 5.8]);
  set.wire(40, [2, 9, 3.4], 1.1);
  set.wire(40, [2, 8.95, 3.4], 1.4);
  // 골목을 건너는 전선
  set.wire(5.4, [3.8, 8.6, -9.4], 0.6);
  set.steam([4.9, 0.02, -7.6], 0.45, 1.1);
}
