/** 물네온 거리의 기본 재질. 32텍셀 = 1m. 빛은 그리지 않는다. */
import type { Asset } from '../kit/asset.ts';
import { defineAsset } from '../kit/asset.ts';
import type { Ramp } from '../kit/pixelcore.ts';
import type { Field, Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const BODY = 4;

function tile(
  name: string,
  size: readonly [number, number],
  seed: number,
  relief: number,
  make: (f: Field) => (u: number, v: number) => Texel | null,
): Asset {
  return defineAsset({
    id: `street/${name}`,
    size,
    maps: { wrap: true, relief },
    paint: (pb, rough) => paintTile(pb, rough, make(createField(size[0], size[1], seed))),
  });
}

/** 얼룩 값을 -1, 0, +1 단계로. 가운데를 넓게 두어 고요한 면을 남긴다 */
const tone = (n: number, spread = 0.13): number => (n < 0.5 - spread ? -1 : n > 0.5 + spread ? 1 : 0);

/** 위에서 흘러내린 자국의 세기, 0..1. 세로로 길고 아래로 갈수록 옅다. from은 흐르기 시작한 곳까지의 거리 */
function drip(f: Field, u: number, from: number, reach: number, salt: number, share = 0.4): number {
  const column = Math.floor(u / 2);
  const wide = f.hash(column, 0, salt);
  if (wide > share) return 0;
  const length = reach * (0.3 + 0.7 * f.hash(column, 1, salt));
  return Math.max(0, 1 - from / length);
}

/** 벗겨지고 녹슨 정도, 0..1 */
const decay = (f: Field, u: number, v: number, cell: number, salt: number): number =>
  f.patches(u, v, cell, salt);

const asphalt = tile('asphalt', [1024, 512], 11, 0.3, (f) => (u, v) => {
  // 골재는 4텍셀 덩어리로 묶고, 닳아서 드러난 곳에만 보인다. 나머지는 고요한 면으로 둔다
  const stone = f.cells(u, v, 4, 5);
  const bare = f.patches(u, v, 64, 6) > 0.52;
  const wide = f.patches(u, v, 128, 1);
  const crack = f.cells(u + Math.round(f.noise(u, v, 8, 8, 20) * 5), v, 128, 9);
  const cracked = crack.edge < 0.8 && f.noise(u, v, 64, 64, 13) > 0.5;
  // 덧댄 자리: 더 검고 고르다
  const patched = u > 150 && u < 214 && v > 40 && v < 84;
  const seam = patched && (u < 152 || u > 212 || v < 42 || v > 82);
  // 물이 고인 곳은 돌 틈이 메워져 평평하다. 그래야 빛이 부서지지 않고 길게 비친다
  const wet =
    f.noise(u, v, 64, 64, 30) * 0.6 + f.noise(u, v, 32, 32, 31) * 0.28 + f.noise(u, v, 8, 8, 32) * 0.12;
  const pool = wet > 0.58;
  const damp = wet > 0.5;
  // 수면은 평평하고, 거칠기만 2텍셀 단위로 흔들려 비친 빛의 가장자리가 도트로 부서진다
  const sway = f.hash(u >> 1, v >> 1, 33);
  const grit = !bare ? 0 : stone.id > 0.82 ? 1 : stone.id < 0.14 ? -1 : 0;
  let step = BODY + tone(wide, 0.1) * 0.5 + grit;
  if (patched) step = BODY - 1;
  if (damp) step = BODY - 1 + (grit > 0 ? 1 : 0);
  if (pool) step = BODY - 2;
  if (seam || cracked) step = pool ? 1 : 0;
  return {
    ramp: R.asphalt,
    step,
    height: pool ? 0 : cracked ? -4 : seam || grit > 0 ? 1 : 0,
    rough: pool ? 0.3 + sway * 0.16 : damp ? 0.5 + sway * 0.1 : cracked ? 0.95 : 0.85,
  };
});

const paver = tile('paver', [256, 256], 12, 0.3, (f) => (u, v) => {
  const row = Math.floor(v / 16);
  const x = (u + (row % 2) * 16) % 256;
  const col = Math.floor(x / 32);
  const [lu, lv] = [x % 32, v % 16];
  const id = f.hash(col, row, 1);
  const chipped = f.hash(col, row, 2) < 0.08 && lu < 5 && lv < 5 && lu + lv < 6;
  const joint = lu === 0 || lv === 0 || chipped;
  const moss = joint && f.patches(u, v, 32, 4) > 0.55;
  if (joint) return { ramp: moss ? R.paint : R.paver, step: moss ? 2 : 1, height: -3, rough: 0.95 };
  const dirt = tone(f.patches(u, v, 32, 7), 0.12);
  return {
    ramp: R.paver,
    step: BODY + (id > 0.75 ? 1 : id < 0.3 ? -1 : 0) + Math.min(0, dirt) + (f.specks(u, v, 0.03, 9) ? -1 : 0),
    height: id > 0.85 ? 1 : 0,
    rough: 0.8 - Math.min(3, Math.max(0, Math.floor((f.patches(u, v, 64, 11) - 0.46) * 25))) * 0.09,
  };
});

const concrete = tile('concrete', [384, 192], 13, 0.3, (f) => (u, v) => {
  const [pu, pv] = [u % 64, v % 48];
  const [col, row] = [Math.floor(u / 64), Math.floor(v / 48)];
  const seam = pu === 0 || pv === 0;
  // 거푸집을 조인 구멍
  const hole = [14, 50].some((x) => [24].some((y) => Math.abs(pu - x) < 2 && Math.abs(pv - y) < 2));
  const crack = f.cells(u, v + Math.round(f.noise(u, v, 8, 8, 21) * 6), 96, 5);
  const cracked = crack.edge < 0.7 && f.noise(u, v, 48, 48, 6) > 0.6;
  const stain = drip(f, u, pv, 40, 40 + row * 7 + col);
  const under = hole
    ? 0
    : drip(f, u, pv < 24 ? 99 : pv - 24, 22, 60, 0.25) * (Math.abs(((pu + 4) % 36) - 18) < 3 ? 1 : 0);
  let step = BODY + 1 + tone(f.patches(u, v, 48, 2), 0.12) * (f.hash(col, row, 3) > 0.3 ? 1 : 0);
  if (stain > 0.35 || under > 0.3) step -= 1;
  if (stain > 0.75) step -= 1;
  if (f.specks(u, v, 0.02, 8)) step -= 1;
  if (seam || cracked) step = 2;
  if (hole) step = 1;
  return {
    ramp: R.concrete,
    step,
    height: hole ? -5 : seam || cracked ? -3 : 0,
    rough: stain > 0.35 ? 0.6 : 0.9,
  };
});

const shutter = tile('shutter', [256, 192], 14, 0.45, (f) => (u, v) => {
  // 6텍셀마다 한 장. 위는 튀어나오고 아래는 들어간다
  const slat = Math.floor(v / 6);
  const at = v % 6;
  const height = [2, 3, 3, 2, 0, -3][at] ?? 0;
  const dent = f.patches(u, v, 32, 3) > 0.7;
  const bare = decay(f, u, v, 64, 7) + (v > 150 ? 0.08 : 0) > 0.69;
  const grime = f.patches(u, v, 32, 12);
  let step = BODY + (f.hash(0, slat, 1) > 0.7 ? 1 : 0) + (grime < 0.36 ? -1 : 0);
  if (at === 5) step = 1;
  if (bare && at !== 5)
    return {
      ramp: R.rust,
      step: BODY - 1 + (f.specks(u, v, 0.2, 5) ? 1 : 0),
      height: height - 1,
      rough: 0.95,
    };
  return { ramp: R.shutter, step, height: dent ? height - 2 : height, rough: 0.45 };
});

const rustPlate = tile('rust-plate', [384, 256], 15, 0.35, (f) => (u, v) => {
  const row = Math.floor(v / 64);
  const x = (u + (row % 2) * 48) % 384;
  const [pu, pv] = [x % 96, v % 64];
  const seam = pu === 0 || pv === 0;
  const lip = pu === 1 || pv === 1;
  const nearEdge = Math.min(pu, 95 - pu, pv, 63 - pv);
  const rivet =
    nearEdge >= 4 &&
    nearEdge <= 5 &&
    ((pu % 16) >> 1 === 2 || (pv % 16) >> 1 === 2) &&
    (pu < 6 || pu > 89 || pv < 6 || pv > 57);
  const run = drip(f, u, pv, 58, 30 + row, 0.45);
  const eaten = decay(f, u, v, 64, 3) + (nearEdge < 7 ? 0.12 : 0) + run * 0.22;
  if (seam) return { ramp: R.rust, step: 0, height: -4, rough: 1 };
  if (eaten > 0.56) {
    const deep = eaten > 0.7;
    return {
      ramp: R.rust,
      step: BODY + (deep ? -2 : 0) + tone(f.patches(u, v, 16, 17), 0.14) + (rivet ? 1 : 0),
      height: (rivet ? 4 : 0) - (deep ? 2 : 1),
      rough: 0.95,
    };
  }
  return {
    ramp: R.paint,
    step: BODY - 1 + (eaten > 0.5 ? 1 : 0) + tone(f.patches(u, v, 32, 21), 0.16) * 0.6 + (rivet ? 1 : 0),
    height: rivet ? 4 : lip ? 1 : 0,
    rough: 0.5,
  };
});

const wallTile = tile('wall-tile', [256, 256], 16, 0.3, (f) => (u, v) => {
  const [lu, lv] = [u % 8, v % 8];
  const [col, row] = [u >> 3, v >> 3];
  const lost = f.patches(col * 8 + 4, row * 8 + 4, 32, 2) > 0.66;
  const joint = lu === 0 || lv === 0;
  if (lost)
    return {
      ramp: R.grout,
      step: BODY + tone(f.patches(u, v, 16, 5)) - (joint ? 1 : 0),
      height: -4,
      rough: 0.95,
    };
  const grime = f.patches(u, v, 64, 7) + drip(f, u, v % 128, 90, 9, 0.3) * 0.25;
  if (joint) return { ramp: R.grout, step: grime > 0.58 ? BODY : BODY + 2, height: -1, rough: 0.9 };
  const id = f.hash(col, row, 1);
  const band = row % 16 === 11 || row % 16 === 13;
  return {
    ramp: band ? R.paint : R.tile,
    step:
      (band ? BODY : BODY + 1) +
      (id > 0.8 ? 1 : id < 0.18 ? -1 : 0) -
      (grime > 0.58 ? 1 : 0) -
      (grime > 0.7 ? 1 : 0),
    rough: grime > 0.58 ? 0.6 : 0.3,
  };
});

const glass = tile('glass', [256, 192], 17, 0.4, (f) => (u, v) => {
  const [lu, lv] = [u % 32, v % 48];
  const [col, row] = [u >> 5, Math.floor(v / 48)];
  if (lu < 3 || lv < 3) {
    const edge = lu === 0 || lv === 0 ? -2 : lu === 2 || lv === 2 ? 2 : 1;
    return { ramp: R.frame, step: BODY + edge, height: 4, rough: 0.5 };
  }
  const id = f.hash(col, row, 1);
  const lit = id < 0.4;
  // 깨진 창: 한 점에서 퍼진 가는 금
  if (id > 0.84) {
    const [dx, dy] = [lu - 20, lv - 18];
    const d = Math.hypot(dx, dy);
    const angle = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) * 7 + Math.sin(d * 0.5) * 0.12;
    const reach = 8 + 20 * f.hash(Math.round(angle) % 7, col, 2);
    if (d < 2.5) return { ramp: R.glass, step: 0, height: -5, rough: 0.9 };
    if (d < reach && Math.abs(angle - Math.round(angle)) * d < 0.55) {
      return { ramp: R.glass, step: 7, height: 1, rough: 0.5 };
    }
  }
  // 안쪽 선반 두 줄의 물건: 병(가는 목), 상자(넓고 낮음), 깡통. 창마다 배열이 다르다
  const upper = lv < 23;
  const base = upper ? 22 : 40;
  const shelf = lv === base || lv === base + 1;
  const item = Math.floor((lu - 3) / 6);
  const at = (lu - 3) % 6;
  const above = base - 1 - lv;
  const kind = f.hash(item + col * 5, row * 2 + (upper ? 0 : 1), 6);
  const bottle =
    kind < 0.36 &&
    above < 11 &&
    (above < 6 ? at > 0 && at < 5 : above < 8 ? at > 1 && at < 4 : at === 2 || at === 3);
  const carton = kind >= 0.36 && kind < 0.58 && above < 7 && at < 5 && above !== 4;
  const can = kind >= 0.58 && kind < 0.8 && above < 5 && at > 0 && at < 5;
  const goods = above >= 0 && lu > 3 && lu < 31 && (bottle || carton || can);
  // 아래 틀에 쌓인 먼지와 빗물 자국
  const dust = lv > 43 - Math.floor(f.hash(u >> 2, row, 4) * 3);
  const streak = drip(f, u, lv, 34, 50 + row, 0.16) > 0.3;
  const solid = shelf || goods;
  const rough = dust ? 0.7 : streak ? 0.45 : 0.12;
  // 창틀 안쪽의 두께와 모서리에 낀 때
  const reveal = lu === 3 || lv === 3;
  const grime = Math.min(lu - 3, 31 - lu) + Math.min(lv - 3, 47 - lv) < 5;
  if (lit) {
    // 칸마다 전구 자리와 밝기가 다르다. 빛의 옅어짐은 발광에만 담고 알베도는 고르게 둔다
    const bulb = 8 + Math.floor(f.hash(col, row, 11) * 18);
    const far = Math.hypot(lu - bulb, lv - 7);
    const power = 0.62 + 0.38 * f.hash(col, row, 12);
    const light = (far < 8 ? 1 : far < 17 ? 0.78 : far < 28 ? 0.58 : 0.42) * power;
    // 반쯤 내린 발
    const blind = f.hash(col, row, 13) > 0.6 && lv < 27;
    if (blind) return { ramp: R.lit, step: lv % 4 === 0 ? 2 : BODY, rough, glow: light * 0.7 };
    const step = reveal ? 2 : solid ? 2 : 6 - (streak || grime ? 1 : 0) - (dust ? 2 : 0);
    return { ramp: R.lit, step, rough, glow: solid || reveal ? 0.4 : light };
  }
  if (reveal) return { ramp: R.glass, step: 1, rough: 0.8 };
  return { ramp: R.glass, step: BODY - (solid ? 2 : 0) + (dust ? 2 : streak ? 1 : 0), rough };
});

const tarp = tile('tarp', [256, 128], 18, 0.4, (f) => (u, v) => {
  const band = Math.floor(u / 16);
  const ramp: Ramp = band % 2 ? R.tarpCream : R.tarpRed;
  // 세로로만 늘어지는 주름. 폭을 두 가지로 섞고 물결 수를 정수로 두어 경계를 잇는다
  const turn = (Math.PI * 2 * u) / 256;
  const fold = Math.sin(turn * 9 + 1) * 1.7 + Math.sin(turn * 16 + 2.4 + Math.sin(turn * 3)) * 1.3;
  const stitch = u % 16 === 0;
  const hem = v % 64;
  const stain =
    0.42 +
    (f.noise(u, v, 32, 32, 5) - 0.5) * 0.14 +
    (v / 128) ** 3 * 0.16 +
    drip(f, u, v, 100, 8, 0.4) * 0.16;
  return {
    ramp,
    step:
      BODY +
      1 -
      (stain > 0.55 ? 1 : 0) -
      (stain > 0.68 ? 1 : 0) -
      (stitch && v % 4 < 2 ? 1 : 0) -
      (hem === 0 ? 2 : 0),
    height: fold - (hem === 0 ? 2 : 0),
    rough: stain > 0.55 ? 0.6 : 0.8,
  };
});

const brick = tile('brick', [256, 192], 19, 0.35, (f) => (u, v) => {
  const row = Math.floor(v / 6);
  const x = (u + (row % 2) * 8) % 256;
  const col = x >> 4;
  const [lu, lv] = [x % 16, v % 6];
  const id = f.hash(col, row, 1);
  const lost = id < 0.035;
  const worn = f.patches(u, v, 32, 4);
  if (lu === 0 || lv === 0 || lost) {
    return {
      ramp: R.mortar,
      step: lost ? 1 : worn > 0.6 ? BODY + 1 : BODY + 2,
      height: lost ? -6 : -3,
      rough: 0.95,
    };
  }
  const burnt = id > 0.86;
  // 회칠이 남은 자리
  const lime = f.patches(u, v, 64, 9) > 0.62;
  return {
    ramp: lime ? R.mortar : R.brick,
    step: BODY + (burnt ? -2 : id > 0.6 ? 1 : id < 0.25 ? -1 : 0) + (lime ? 1 : 0) - (worn < 0.36 ? 1 : 0),
    height: id > 0.75 ? 1 : 0,
    rough: 0.88,
  };
});

const wood = tile('wood', [256, 256], 20, 0.35, (f) => (u, v) => {
  const board = Math.floor((v * 3) / 32);
  const top = Math.ceil((board * 32) / 3);
  const lv = v - top;
  const cut = Math.floor(f.hash(board, 0, 1) * 256);
  const run = (u - cut + 256) % 256;
  const along = run % 128;
  const id = f.hash(board, (run >> 7) * 2 + (along < 70 ? 0 : 1), 2);
  if (lv === 0 || along === 0 || along === 70) return { ramp: R.wood, step: 0, height: -4, rough: 1 };
  const nail = (along === 3 || along === 73) && (lv === 3 || lv === 7);
  const vein = f.noise(u, v, 32, 2, 5 + board);
  const wet = f.patches(u, v, 32, 11);
  return {
    ramp: R.wood,
    step:
      BODY +
      (id > 0.7 ? 1 : id < 0.3 ? -1 : 0) +
      (vein > 0.68 ? -1 : vein < 0.2 ? 1 : 0) +
      (wet < 0.36 ? -1 : 0) -
      (nail ? 3 : 0),
    height: vein > 0.68 ? -1 : 0,
    rough: 0.85,
  };
});

const corrugated = tile('corrugated', [256, 256], 21, 0.5, (f) => (u, v) => {
  const wave = [-3, -1, 2, 3, 3, 2, -1, -3][u % 8] ?? 0;
  const lap = v % 64;
  const screw = lap >= 4 && lap <= 5 && u % 16 >= 3 && u % 16 <= 4;
  const run = drip(f, u, lap, 44, 3, 0.35);
  const eaten = f.patches(u, v, 64, 6) + run * 0.25;
  if (lap === 0) return { ramp: R.zinc, step: 1, height: -5, rough: 0.9 };
  if (eaten > 0.66)
    return {
      ramp: R.rust,
      step: BODY + (eaten > 0.74 ? -1 : 1) + (u % 8 === 0 ? -1 : 0),
      height: wave,
      rough: 0.92,
    };
  return {
    ramp: R.zinc,
    step:
      BODY +
      (f.hash(Math.floor(u / 32), Math.floor(v / 64), 9) > 0.5 ? 1 : 0) -
      (u % 8 === 0 ? 1 : 0) -
      (screw ? 3 : 0),
    height: wave + (screw ? 2 : 0),
    rough: 0.35,
  };
});

const treadPlate = tile('tread-plate', [256, 256], 22, 0.4, (f) => (u, v) => {
  const [pu, pv] = [u % 64, v % 64];
  if (pu === 0 || pv === 0) return { ramp: R.steel, step: 0, height: -5, rough: 1 };
  // 가로세로로 엇갈린 돌기. 빗금은 끝이 이어져 철망으로 읽힌다
  const [cx, cy] = [u >> 3, v >> 3];
  const [lu, lv] = [u % 8, v % 8];
  const [long, short] = (cx + cy) % 2 ? [lu, lv] : [lv, lu];
  const bump = long > 0 && long < 7 && (short === 3 || short === 4) && f.patches(u, v, 64, 12) < 0.6;
  const worn = f.patches(u, v, 32, 3);
  const rusty = f.patches(u, v, 64, 7) > 0.66;
  return {
    ramp: rusty ? R.rust : R.steel,
    step: BODY - 1 + (bump ? (worn > 0.42 ? 4 : 2) : 0) - (worn < 0.35 ? 1 : 0),
    height: bump ? 4 : 0,
    rough: rusty ? 0.95 : bump ? 0.35 : 0.55,
  };
});

/** 차선 도장. 바닥 위에 얹는 얇은 판이며, 벗겨진 곳은 비어 있다 */
const lane = tile('lane', [256, 8], 23, 0.2, (f) => (u, v) => {
  if (u % 128 >= 72) return null;
  const chip = f.noise(u, v, 16, 4, 1) * 0.8 + f.hash(u >> 1, v >> 1, 2) * 0.2;
  if (chip > 0.62) return null;
  return { ramp: R.concrete, step: BODY + (chip > 0.5 ? 0 : 2), height: 0, rough: chip > 0.5 ? 0.8 : 0.6 };
});

export default [
  lane,
  asphalt,
  paver,
  concrete,
  shutter,
  rustPlate,
  wallTile,
  glass,
  tarp,
  brick,
  wood,
  corrugated,
  treadPlate,
];
