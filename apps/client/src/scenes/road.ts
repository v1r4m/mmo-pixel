import { ROAD } from '@caravan/content';
import { createRng, TRIP } from '@caravan/shared';
import { Group, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Vec } from '../engine/geometry.ts';
import { box } from '../engine/geometry.ts';
import { Lamp } from '../engine/lamps.ts';
import { mirrored } from '../engine/wet.ts';
import type { NeonSign, SignId } from '../world/neon.ts';
import { createSign } from '../world/neon.ts';
import { Building } from '../world/parts.ts';
import type { Skin } from './outskirts.ts';
import type { StageSet } from './set.ts';

/** 달리는 빠르기, m/s. 60번 그리는 화면에서 한 번에 5텍셀이다 */
const SPEED = 300 / 32;
/** 제 빠르기가 될 때까지, 초 */
const START = 4;

/** 떠난 지 t초에 달려온 거리, m */
export const travelled = (t: number): number =>
  t < START ? (SPEED * t * t) / (2 * START) : SPEED * (t - START / 2);

/** 차가 서는 곳 */
export const [ROAD_X = 0] = ROAD.camps;
/** 화면 밖까지의 여유, m */
const MARGIN = 26;
/** 한 토막의 폭, m */
const SPAN = 24;
const SECTIONS = Math.ceil((travelled(TRIP / 1000) + 2 * MARGIN) / SPAN);
/** 한 번 달리는 만큼을 처음부터 끝까지 따로 짓는다. 되풀이되는 곳이 없다 */
export const LAP = SECTIONS * SPAN - 2 * MARGIN;
const FROM = ROAD_X - MARGIN;
const TO = FROM + SECTIONS * SPAN;
const LENGTH = TO - FROM;

/** 길가의 난간이 선 z. 너머로 아랫동네가 내려다보인다 */
const EDGE = -5.4;
/** 카메라 앞을 스치는 난간의 z. 더 앞에 두면 화면 아래로 빠진다 */
const NEAR = 4.4;
/** 아랫동네의 바닥 */
const DEEP = -5;

type Rng = () => number;
const between = (r: Rng, a: number, b: number): number => a + (b - a) * r();
/** 벽의 격자에 맞춘다 */
const quarter = (v: number): number => Math.round(v * 4) / 4;
const pick = <const T>(r: Rng, list: readonly [T, ...T[]]): T =>
  list[Math.floor(r() * list.length)] ?? list[0];

const WALLS = ['concrete', 'brick', 'wall-tile', 'corrugated', 'rust-plate'] as const;
const PANES = [
  'window-dark',
  'window-blind',
  'window-blind',
  'window-lit',
  'window-lit',
  'window-boarded',
  'window-broken',
] as const;
type Town = Building<Skin>;

/** 옥상에 얹힌 것 */
function clutter(b: Town, r: Rng, x: number, top: number, z: number, last: string): string {
  const all = ['tank', 'hut', 'antenna', 'blower', 'chimney', 'frame', 'bare'] as const;
  const what = pick(r, all.filter((one) => one !== last) as unknown as typeof all);
  const back = z - 1.6;
  if (what === 'tank')
    b.tank(pick(r, ['wood', 'corrugated']), between(r, 0.55, 0.85), between(r, 1, 1.5), [x, top, back]);
  if (what === 'hut') b.hut(pick(r, ['wall-tile', 'corrugated', 'concrete']), 1.7, 2.2, [x, top, back + 0.2]);
  if (what === 'antenna') b.antenna(between(r, 1.6, 2.8), [x, top, back]);
  if (what === 'blower') b.blower(pick(r, ['rust-plate', 'corrugated']), [x, top, back], r() < 0.5 ? 1 : -1);
  if (what === 'chimney') b.chimney(between(r, 1.2, 2), [x, top, back]);
  if (what === 'frame') b.scaffold(between(r, 2.4, 3.8), between(r, 1.6, 2.6), [x, top, back], 'rust-plate');
  return what;
}

/** 난간 너머로 지붕만 올라온 낮은 집들 */
function roofs(b: Town, r: Rng, from: number, to: number): void {
  let last = '';
  for (let x = from; x < to - 3; ) {
    const w = quarter(between(r, 4.5, 7.5));
    const top = quarter(between(r, 0.5, 3.1));
    const z = -between(r, 7, 9);
    const at = x + w / 2;
    b.block(pick(r, WALLS), w, top - DEEP, 4, at, DEEP, z);
    b.coping('concrete', at - w / 2, at + w / 2, top, z);
    if (top > 1.9) b.window('concrete', pick(r, PANES), at + between(r, -1, 1), top - 1.8, z);
    last = clutter(b, r, at + between(r, -1.2, 1.2), top + 0.05, z, last);
    x += w + between(r, 0.8, 3.4);
  }
}

/** 바로 옆과 바로 위에 걸린 창은 피하고, 사람이 비치는 창은 한 집에 하나만 둔다 */
function pane(r: Rng, used: string[]): (typeof PANES)[number] {
  const free = PANES.filter(
    (one) => !used.slice(-3).includes(one) && !(one === 'window-lit' && used.includes(one)),
  );
  const next = free[Math.floor(r() * free.length)] ?? 'window-dark';
  used.push(next);
  return next;
}

/** 창이 늘어선 높은 집. 층과 칸이 저마다 다르고 하나쯤은 벽이 비었다 */
function tall(b: Town, r: Rng, at: number): void {
  const w = quarter(between(r, 5, 8));
  const top = quarter(between(r, 4.8, 9));
  const z = -between(r, 7, 8.4);
  b.block(pick(r, WALLS), w, top - DEEP, 4, at, DEEP, z);
  if (r() < 0.5) b.parapet('concrete', at - w / 2, at + w / 2, top, z, 0.5, between(r, 1, 2.4));
  else b.coping('concrete', at - w / 2, at + w / 2, top, z);
  const columns = Math.floor((w - 0.8) / between(r, 1.8, 2.3));
  const step = (w - 0.8) / columns;
  const rise = between(r, 2.2, 2.7);
  const used: string[] = [];
  for (let y = top - 2; y > -1.4; y -= rise)
    for (let i = 0; i < columns; i++) {
      const x = at - w / 2 + 0.4 + step * (i + 0.5);
      const what = r();
      if (what < 0.68) b.window('concrete', pane(r, used), x, y, z);
      else if (what < 0.84) b.ac(x, y + 0.2, z, between(r, 0.4, 1.2), r() < 0.5 ? 'ac' : 'ac-old', r() < 0.5);
    }
  if (r() < 0.6)
    b.pipe('rust-plate', 0.07, [
      [at + w / 2 - 0.25, top - 0.4, z + 0.1],
      [at + w / 2 - 0.25, -2, z + 0.1],
    ]);
  // 곁에 붙여 지은 낮은 채. 네모난 윤곽을 끊는다
  const side = r() < 0.5 ? -1 : 1;
  const [wide, low] = [quarter(between(r, 1.75, 3)), quarter(top - between(r, 1.3, 3))];
  const by = at + side * (w / 2 + wide / 2 - 0.25);
  b.block(pick(r, WALLS), wide, low - DEEP, 3.4, by, DEEP, z + 0.35);
  b.coping('concrete', by - wide / 2, by + wide / 2, low, z + 0.35);
  if (r() < 0.6) b.antenna(between(r, 1.2, 2), [by, low, z - 1]);
  else
    b.pipe('rust-plate', 0.09, [
      [by, low, z - 0.8],
      [by, low + 1.6, z - 0.8],
      [by + side * 0.5, low + 1.6, z - 0.8],
    ]);
  if (top < 6) clutter(b, r, at, top, z, '');
}

/** 위층이 무너진 집 */
function wreck(b: Town, r: Rng, at: number): void {
  const w = quarter(between(r, 4.5, 6));
  const top = quarter(between(r, 1.8, 3.4));
  const z = -between(r, 7, 8);
  const skin = pick(r, ['brick', 'concrete']);
  b.block(skin, w, top - DEEP, 4, at, DEEP, z);
  b.ruin(skin, 'wood', [w, between(r, 2, 2.8), 4], [at, top, z], {
    side: r() < 0.5 ? 'left' : 'right',
    w: between(r, 2, 3),
    h: between(r, 1.4, 2.1),
  });
  b.window('concrete', pick(r, PANES), at - 1.2, top - 1.9, z);
  b.window('concrete', pick(r, PANES), at + 1.1, top - 1.9, z);
}

/** 옹벽 위에 되는대로 쌓은 컨테이너 */
function stacks(b: Town, r: Rng, from: number, to: number): void {
  b.block('concrete', to - from, 4.6, 6, (from + to) / 2, DEEP, -6.6);
  for (let x = from + 0.4; x < to - 5; ) {
    const high = pick(r, [1, 1, 2, 2]);
    for (let i = 0; i < high; i++) {
      const skin = pick(r, ['corrugated', 'shutter', 'rust-plate']);
      const shift = between(r, -0.4, 0.4);
      b.block(skin, 5.5, 2.25, 2.3, x + 2.75 + shift, -0.4 + i * 2.35, -7.2 - r() * 0.6);
      for (const side of [-2.72, 2.72])
        b.block('steel', 0.14, 2.35, 0.14, x + 2.75 + shift + side, -0.4 + i * 2.35, -7.15);
    }
    x += 5.5 + between(r, 0.5, 2.6);
  }
}

/** 길을 가로지르는 고가. 기둥은 난간 쪽에만 있다: 차를 가리지 않는다 */
function overpass(b: Town, r: Rng, at: number): void {
  const w = between(r, 7, 9);
  b.block('concrete', w, 1.3, 14, at, 5, 0.9);
  b.block('concrete', w + 0.3, 0.3, 14.2, at, 4.86, 1);
  for (const side of [-1, 1]) {
    b.block('concrete', 1.1, 9.9, 1.2, at + side * (w / 2 - 1.1), DEEP, -5.7);
    b.block('concrete', 1.7, 0.6, 1.8, at + side * (w / 2 - 1.1), 4.3, -5.4);
  }
  b.pipe('rust-plate', 0.09, [
    [at - w / 2, 5.5, 1],
    [at + w / 2, 5.5, 1],
  ]);
  b.pipe('rust-plate', 0.07, [
    [at - w / 2 + 2.1, 4.8, -5.6],
    [at - w / 2 + 2.1, 0, -5.6],
  ]);
}

/** 하나뿐인 간판들과 그것을 세운 자리, 0..1. 같은 것을 두 번 보지 않는다 */
const SIGNS: readonly (readonly [SignId, along: number, y: number])[] = [
  ['radio', 0.07, 3.7],
  ['moon', 0.19, 3.5],
  ['whale', 0.32, 4],
  ['repair', 0.44, 3.7],
  ['fish', 0.57, 3.4],
  ['pharmacy', 0.68, 4],
  ['noodle', 0.8, 3.5],
  ['inn', 0.92, 3.6],
];
const KINDS = ['roofs', 'tall', 'wreck', 'stacks', 'overpass', 'open'] as const;

/** 이어지는 토막들의 차례. 바로 앞의 둘과 같은 것은 오지 않고, 고가는 드물다 */
export function sections(count: number, seed: number): (typeof KINDS)[number][] {
  const r = createRng(seed * 919);
  const made: (typeof KINDS)[number][] = [];
  while (made.length < count) {
    const next = pick(r, ['roofs', 'roofs', 'tall', 'tall', 'wreck', 'stacks', 'open', 'overpass'] as const);
    if (made.slice(-2).includes(next)) continue;
    if (next === 'overpass' && made.slice(-9).includes(next)) continue;
    made.push(next);
  }
  return made;
}

/** 길가: 턱, 난간, 방호벽, 가로등, 표지판. 구간마다 달라진다 */
function roadside(set: StageSet<Skin | 'asphalt' | 'paver' | 'glass' | 'lane'>, b: Town, r: Rng): void {
  for (let x = FROM; x < TO; ) {
    const w = Math.min(TO - x, quarter(between(r, 9, 22)));
    const kind = r();
    if (kind < 0.55) {
      b.block('concrete', w, 0.4, 0.4, x + w / 2, 0, EDGE + 0.2);
      b.railing(x, x + w, 0.4, EDGE, r() < 0.5 ? Math.floor(r() * (w / 0.75)) : -1);
    } else if (kind < 0.85) {
      // 방호벽은 토막마다 조금씩 틀어졌다
      for (let at = x; at < x + w - 0.5; at += 2.5)
        b.block('concrete', 2.4, 0.85, 0.35, at + 1.25, 0, EDGE + 0.15 + r() * 0.25);
    } else b.block('concrete', w, 0.4, 0.4, x + w / 2, 0, EDGE + 0.2);
    x += w;
  }
  for (let x = FROM + 9; x < TO; x += between(r, 21, 31)) {
    set.steel(0.12, 4.6, 0.12, [x, 2.3, -4.9]);
    set.steel(0.28, 0.1, 0.28, [x, 0.05, -4.9]);
    set.steel(0.1, 0.1, 1.5, [x, 4.6, -4.2]);
    // 꺼진 등도 있다
    if (r() < 0.2) continue;
    const lamp = new Lamp(0x5fb4e8, 13, 8);
    set.lamp(0x9fdcff, [0.5, 0.06, 0.2], [x, 4.5, -3.6], lamp, [0, -1.7, 0.4]);
  }
  for (let x = FROM + 17; x < TO; x += between(r, 34, 58)) {
    const h = between(r, 1.7, 2.3);
    b.bar([x, 0, -4.7], [x, h + 0.7, -4.7], 0.04);
    b.block('steel', between(r, 0.7, 1.5), 0.7, 0.05, x, h, -4.64);
  }
  // 길에 남은 차선. 가까운 줄과 갓길의 줄
  for (const z of [3.1, -3.9]) set.floor('lane', LENGTH, 0.25, (FROM + TO) / 2, 0.008, z);
}

/** 카메라 바로 앞을 스치는 난간과 기둥. 성기게 둔다: 자주 지나가면 눈이 아프다 */
function foreground(set: StageSet<Skin | 'asphalt' | 'paver' | 'glass' | 'lane'>, r: Rng): void {
  for (let x = FROM + 6; x < TO - 24; ) {
    const w = between(r, 9, 22);
    for (const y of [0.62, 1.08]) set.steel(w, 0.08, 0.07, [x + w / 2, y, NEAR]);
    const posts = Math.round(w / 2.1);
    for (let i = 0; i <= posts; i++) set.steel(0.1, 1.3, 0.1, [x + (w * i) / posts, 0.45, NEAR]);
    x += w + between(r, 6, 26);
  }
}

/** 길에 고인 물. 간격이 서로 나누어떨어지지 않아 겹친 모양이 되풀이되지 않는다 */
export const ROAD_PUDDLES = [
  { x: ROAD_X, z: 1.9, w: 3.2, d: 0.7, along: { every: 13.7, from: FROM, to: TO } },
  { x: ROAD_X + 5, z: -4.3, w: 2.4, d: 0.45, along: { every: 21.3, from: FROM, to: TO } },
];

export interface Road {
  readonly signs: readonly NeonSign[];
  /** 차가 달려온 거리에 맞춰 전조등과 미등을 옮긴다. 서 있으면 비운다 */
  drive(metres: number | undefined): void;
}

/** 고가 도로. 차는 제자리에 있는 셈이지만 그림에서는 정말로 이 길을 달린다: 그래야 물과 안개와 먼 도시가 함께 흐른다 */
export async function buildRoad(
  set: StageSet<Skin | 'asphalt' | 'paver' | 'glass' | 'lane'>,
  seed: number,
  /** 앞뒤 등이 길에 비치는 정도. 낮에는 거의 보이지 않는다 */
  dark: number,
): Promise<Road> {
  const r = createRng(seed * 733);
  set.floor('asphalt', LENGTH, 21, (FROM + TO) / 2, 0, 15.2);
  const kinds = sections(SECTIONS, seed);
  // 한 덩어리로 지으면 화면 밖까지 다 그린다. 토막마다 나눈다
  for (const [i, kind] of kinds.entries()) {
    const b = new Building<Skin>(seed * 557 + i);
    const [from, middle] = [FROM + i * SPAN, FROM + (i + 0.5) * SPAN];
    const to = from + SPAN;
    if (kind === 'roofs') roofs(b, r, from, to);
    if (kind === 'stacks') stacks(b, r, from + between(r, 0, 3), to - between(r, 0, 4));
    if (kind === 'open' && r() < 0.6) roofs(b, r, from, middle - 2);
    if (kind === 'overpass') overpass(b, r, middle);
    if (kind === 'tall' || kind === 'wreck') {
      const at = middle + between(r, -4, 4);
      (kind === 'tall' ? tall : wreck)(b, r, at);
      if (r() < 0.7) roofs(b, r, from, at - 5.5);
      if (r() < 0.7) roofs(b, r, at + 5.5, to);
    }
    await set.raise(b);
  }
  const side = new Building<Skin>(seed * 659);
  roadside(set, side, r);
  await set.raise(side);
  foreground(set, r);

  const signs = await Promise.all(
    SIGNS.map(async ([id, along, y], i) => {
      // 토막과 토막 사이. 높은 집은 토막 가운데에 있어 창을 가리지 않는다
      const x = FROM + Math.round((MARGIN + along * LAP) / SPAN) * SPAN;
      const sign = await createSign(id, seed * 37 + i, set.air.ambient);
      sign.object.position.set(x, y, -6.3);
      set.scene.add(mirrored(sign.object));
      const frame = new Building<Skin>(seed + i);
      // 난간 바로 뒤에 세운 철골
      frame.scaffold(3.6, 6.6, [x, y - 5.4, -6.7]);
      await set.raise(frame);
      return sign;
    }),
  );

  // 켜진 등의 유리. 차체의 그림에 있는 등 위에 붙는다
  const glass = (color: number, [w, h]: readonly [number, number], at: Vec): Mesh => {
    const mesh = new Mesh(
      box(w, h, 0.05),
      new MeshStandardNodeMaterial({ color: 0x000000, emissive: color }),
    );
    mesh.position.set(...at);
    return mesh;
  };
  const lit = new Group();
  lit.add(
    glass(0xffe6b8, [5 / 32, 6 / 32], [133 / 32, 1, 0.02]),
    glass(0xff4034, [3 / 32, 6 / 32], [-137.5 / 32, 1.08, 0.02]),
  );
  set.scene.add(mirrored(lit));
  const head = new Lamp(0xffc48a, 7, 9);
  const tail = new Lamp(0xff3a3a, 2, 4);
  set.scene.add(head, tail);
  const drive = (metres: number | undefined): void => {
    lit.visible = metres !== undefined;
    lit.position.x = ROAD_X + (metres ?? 0);
    head.share = tail.share = metres === undefined ? 0 : dark;
    head.position.set(ROAD_X + (metres ?? 0) + 5.9, 0.9, -0.8);
    tail.position.set(ROAD_X + (metres ?? 0) - 5.1, 0.8, -0.6);
  };
  drive(undefined);
  return { signs, drive };
}
