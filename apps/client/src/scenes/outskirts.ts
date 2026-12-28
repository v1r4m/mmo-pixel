import { MARKET } from '@caravan/content';
import { BARE, FIRST_EXTERIORS, FIRST_PAINTS, PLAIN } from '@caravan/shared';
import { Lamp } from '../engine/lamps.ts';
import { mirrored } from '../engine/wet.ts';
import { createShells, glimmer } from '../world/camper.ts';
import type { SignId } from '../world/neon.ts';
import { Building } from '../world/parts.ts';
import type { StageSet } from './set.ts';

export type Skin =
  | 'concrete'
  | 'brick'
  | 'wood'
  | 'shutter'
  | 'wall-tile'
  | 'corrugated'
  | 'rust-plate'
  | 'tread-plate'
  | 'tarp';

const { lot: LOT, camps, hookups, streetlights } = MARKET;
/** 난간이 선 낭떠러지의 z. 너머로 도시가 내려다보인다 */
const EDGE = -5.4;

/** 주차장의 오른쪽 끝. 여기서부터 왼쪽은 뒤가 트여 있다 */
const YARD = -67;

/** 시장 밖의 간판. 자리마다 하나를 넘지 않는다 */
export const OUTER_SIGNS: readonly (readonly [SignId, x: number, y: number, z: number])[] = [
  ['repair', 42.4, 4.2, -7.15],
  ['whale', 64.3, 4.5, -8.35],
  ['radio', -32.4, 4.35, -7.15],
  ['fish', -54.2, 4.15, -8.35],
  ['rest', LOT - 7.4, 1.1, -2.6],
];

/** 난간 너머 아랫동네의 지붕과 꼭대기 층들. 차 위로 하늘이 열리게 띄엄띄엄 세운다 */
function west(seed: number): Building<Skin> {
  const b = new Building<Skin>(seed * 307);
  b.railing(YARD, -22.2, 0.4, EDGE, 31);
  // 전파사: 낮은 옥상과 간판
  b.block('wall-tile', 6.4, 7.6, 4, -32.4, -5, -7.4);
  b.coping('concrete', -35.6, -29.2, 2.6, -7.4);
  b.scaffold(4.1, 2.2, [-32.4, 2.8, -7.5]);
  b.hut('corrugated', 1.6, 2.2, [-29.9, 2.7, -8.8]);
  b.antenna(2.4, [-35, 2.7, -8.6]);
  b.blower('rust-plate', [-34.4, 2.7, -8.2], -1, 0.5);
  // 높은 살림집: 옥상이 무너졌다
  b.block('concrete', 4.6, 10.4, 4, -43.6, -5, -8.2);
  b.ruin('concrete', 'wood', [4.6, 2.3, 4], [-43.6, 5.4, -8.2], { side: 'left', w: 2.6, h: 1.8 });
  b.window('concrete', 'window-lit', -42.6, 3.7, -8.2);
  b.window('concrete', 'window-blind', -44.5, 3.7, -8.2);
  b.window('concrete', 'window-dark', -44.5, 1.6, -8.2);
  b.ac(-43.5, 2.9, -8.2, 0.6);
  b.pipe('rust-plate', 0.07, [
    [-41.5, 5.2, -8.1],
    [-41.5, 0, -8.1],
  ]);
  // 생선 가게의 지붕
  b.block('corrugated', 7, 7, 4, -54.2, -5, -8.6);
  b.coping('concrete', -57.7, -50.7, 2, -8.6);
  b.scaffold(4.6, 2.9, [-54.2, 2.2, -8.7], 'rust-plate');
  b.tank('wood', 0.7, 1.3, [-51.4, 2.1, -10], 1);
  b.chimney(1.6, [-57, 2.1, -9.8]);
  // 벽돌집
  b.block('brick', 4.2, 10, 4, -64.6, -5, -8.4);
  b.coping('concrete', -66.7, -62.5, 5, -8.4);
  b.window('concrete', 'window-lit', -65.5, 3, -8.4);
  b.window('concrete', 'window-boarded', -63.7, 3, -8.4);
  b.tank('corrugated', 0.7, 1.1, [-65.3, 5.1, -10], 0.8);
  // 길의 끝: 주차장을 막은 창고
  b.block('rust-plate', 8, 6, 5, -89.4, 0, 0.6);
  b.coping('concrete', -93.4, -85.4, 6, 0.6);
  return b;
}

function east(seed: number): Building<Skin> {
  const b = new Building<Skin>(seed * 401);
  b.railing(19.9, 90.5, 0.4, EDGE, 24);
  // 시장 끝의 창고: 콘크리트로 덧댄 아랫벽, 셔터와 쪽문, 옥상 설비
  b.block('concrete', 7.3, 2.95, 0.14, 16.15, 0, -2.3);
  b.railing(16.4, 19.6, 5.75, -2.7, 2);
  b.tank('wood', 0.8, 1.3, [14.7, 5.6, -4.6], 1.1);
  b.hut('concrete', 1.7, 2.2, [17.6, 5.6, -4.8]);
  b.antenna(2.2, [19.2, 5.6, -4.4]);
  b.window('concrete', 'window-lit', 18, 3.3, -2.4);
  b.shutter('concrete', 'shutter', 2.6, 2.3, 0.18, [14.2, 0, -2.3]);
  b.entry('concrete', 17.3, 0, -2.3, 'door-grey');
  b.ac(15.6, 3.6, -2.4, 0.6, 'ac-old');
  b.pipe('rust-plate', 0.07, [
    [16.1, 5.4, -2.2],
    [16.1, 0, -2.2],
  ]);
  b.coping('concrete', 12.55, 19.8, 5.6, -2.4);
  // 뒤로 물러난 벽돌집
  b.block('brick', 4.4, 10.6, 4, 31.2, -5, -8.8);
  b.ruin('brick', 'wood', [4.4, 2.2, 4], [31.2, 5.6, -8.8], { side: 'right', w: 2.2, h: 1.7 });
  b.window('concrete', 'window-lit', 30.3, 3.8, -8.8);
  b.window('concrete', 'window-dark', 32.2, 3.8, -8.8);
  b.ac(31.3, 2.6, -8.8, 0.5, 'ac-old');
  // 고치는 집
  b.block('corrugated', 7.4, 7.4, 4, 42.4, -5, -7.4);
  b.coping('concrete', 38.7, 46.1, 2.4, -7.4);
  b.scaffold(4.4, 2.2, [42.4, 2.6, -7.5]);
  b.tank('corrugated', 0.75, 1.2, [45.2, 2.5, -9], 0.9);
  b.blower('rust-plate', [39.6, 2.5, -8.6], 1, 0.6);
  // 비상계단이 걸린 탑
  b.block('concrete', 4, 12.2, 4, 53.8, -5, -8.6);
  b.parapet('concrete', 51.8, 55.8, 7.2, -8.6, 0.5, 1.6);
  b.escape('tread-plate', 52, 55.6, [2.6, 4.8], -8.6);
  b.window('concrete', 'window-blind', 53, 5.2, -8.6);
  b.window('concrete', 'window-lit', 54.6, 5.2, -8.6);
  b.antenna(2, [52.8, 7.3, -10.2]);
  // 고래탕의 지붕
  b.block('wall-tile', 7.2, 6.8, 4, 64.3, -5, -8.6);
  b.coping('concrete', 60.7, 67.9, 1.8, -8.6);
  b.scaffold(4.9, 3.9, [64.3, 2, -8.75], 'corrugated');
  // 글자 뒤로 먼 도시의 간판이 비치지 않게 덧댄 판
  b.block('corrugated', 2.8, 1.9, 0.06, 64.4, 3.4, -8.72);
  b.hut('wall-tile', 1.7, 2.2, [67, 1.9, -10], 'door-red');
  // 물탱크 집
  b.block('wood', 5, 8.6, 4, 75.4, -5, -8.4);
  b.coping('concrete', 72.9, 77.9, 3.6, -8.4);
  b.tank('wood', 0.8, 1.4, [74.4, 3.7, -10], 1.1);
  b.window('concrete', 'window-lit', 76.4, 1.9, -8.4);
  b.railing(72.9, 77.9, 3.75, -8.6, 3);
  // 길의 끝
  b.block('concrete', 8, 6.4, 5, 95.4, 0, 0.6);
  b.parapet('concrete', 91.4, 99.4, 6.4, 0.6, 0.5, 1.4);
  return b;
}

/** 시장 양쪽으로 이어지는 캠프: 난간 앞에 자리가 한 줄로 서고, 왼쪽 끝은 외곽 주차장이다 */
export async function buildOutskirts(
  set: StageSet<Skin | 'asphalt' | 'paver' | 'glass'>,
  seed: number,
): Promise<void> {
  for (const side of [-1, 1]) {
    set.floor('asphalt', 70, 21, side * 65, 0, 15.2);
  }
  // 낭떠러지 끝의 턱
  for (const [w, x] of [
    [22.5, -33.25],
    [22.5, -55.75],
    [24, 32],
    [24, 56],
    [24, 80],
  ] as const)
    set.put('concrete', w, 0.4, 0.4, x, 0, -5.2);
  await set.raise(west(seed));
  await set.raise(east(seed));

  // 자리마다 전기 기둥. 차에 물과 전기를 대는 곳이라 자리임을 알려 준다
  for (const { x, z } of hookups) {
    set.put('rust-plate', 0.3, 1, 0.24, x, 0, z + 0.12);
    set.steel(0.38, 0.05, 0.3, [x, 1.02, z]);
    set.lamp(0xffb35c, [0.1, 0.06, 0.03], [x, 0.8, z + 0.13]);
  }
  // 바퀴를 받치는 턱
  for (const camp of camps) {
    if (camp === MARKET.homeX) continue;
    for (const wheel of [-2.9, 2.35]) set.put('concrete', 0.24, 0.12, 0.7, camp + wheel - 0.75, 0, -0.5);
  }
  set.steel(0.44, 0.07, 0.3, [17.3, 2.72, -2.1]);
  set.lamp(0xffd0a0, [0.28, 0.07, 0.18], [17.3, 2.65, -2.1], new Lamp(0xffb070, 9, 4.5), [0, -0.3, 0.5]);
  // 등은 옆 차의 뒷면에서 떨어뜨린다. 가까우면 하얗게 탄다
  for (const { x, z } of streetlights) {
    set.steel(0.12, 4.4, 0.12, [x, 2.2, z]);
    set.steel(0.28, 0.1, 0.28, [x, 0.05, z]);
    set.steel(1.3, 0.1, 0.24, [x - 0.5, 4.4, z]);
    set.lamp(
      0x9fdcff,
      [0.7, 0.06, 0.16],
      [x - 0.7, 4.32, z + 0.05],
      new Lamp(0x5fb4e8, 13, 8),
      [0, -1.9, 0.5],
    );
  }

  // 앞을 가로지르는 전봇대와 전선. 차 사이에만 세운다: 차를 가리지 않는다
  for (const x of [-84.2, -42.9, 41.9, 86.1]) {
    set.front('concrete', 0.26, 12, 0.26, x, -0.2, 4.9);
    set.front('rust-plate', 0.36, 0.5, 0.3, x, 3.1, 5);
    for (const y of [0.9, 1.05, 6.2]) set.steel(0.3, 0.05, 0.3, [x, y, 4.77]);
    for (const y of [8.4, 9]) set.steel(1.5, 0.08, 0.08, [x, y, 4.75]);
  }
  for (const x of [-78, -38, 42, 82])
    for (const [y, sag] of [
      [9, 1.1],
      [8.95, 1.4],
    ] as const)
      set.wire(40, [x, y, 3.4], sag);
  // 앞쪽의 난간 토막
  for (const [from, to] of [
    [-56, -48],
    [34, 41],
    [74, 82],
  ] as const) {
    for (const y of [0.5, 0.98]) set.steel(to - from, 0.07, 0.07, [(from + to) / 2, y, 6.2]);
    for (let x = from + 0.2; x < to; x += 1.5) set.steel(0.09, 1.2, 0.09, [x, 0.42, 6.2]);
  }
  set.steam([-60, 0.02, -4.4], 0.4, 2.3);
  set.steam([48.6, 0.02, -4.4], 0.4, 0.5);

  // 주차장: 자리를 얻지 못한 차들이 뒤에 겹겹이 서 있다
  set.floor('asphalt', 29, 12, -81.5, 0, -5.8);
  await parkRow(set);
}

/** 주차장 뒷줄의 차. 등은 켜지 않는다: 창의 불빛만 보인다 */
async function parkRow<Id extends string>(set: StageSet<Id>): Promise<void> {
  const row = await createShells(2);
  row.forEach(({ object, lamps, dress }, i) => {
    object.remove(...lamps);
    const { roof } = FIRST_EXTERIORS[i ? 3 : 1] ?? BARE;
    dress({ make: 1, paint: FIRST_PAINTS[i ? 7 : 3] ?? PLAIN, exterior: { ...BARE, roof } });
    glimmer(object, 0.6);
    object.position.set(LOT + (i ? 5.4 : -4.6), 0, -7.4 - i * 0.6);
    set.scene.add(mirrored(object));
  });
}
