/** 건물 부품의 앞면: 창 다섯 가지, 철문, 실외기, 환풍기, 통풍구, 계량기. 빛은 불 켜진 창의 발광에만 있다 */
import type { Fitting } from '@caravan/shared';
import { FITTINGS, FITTINGS_SHEET, fittingAt } from '@caravan/shared';
import { defineAsset } from '../kit/asset.ts';
import type { Ramp } from '../kit/pixelcore.ts';
import type { Texel } from '../kit/tile.ts';
import { createField, paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const f = createField(256, 256, 61);
const BODY = 4;
/** x는 왼쪽, y는 위에서 잰다 */
type Draw = (x: number, y: number) => Texel;

/** 창틀과 가운데 살. 유리 자리면 null */
function sash(x: number, y: number): Texel | null {
  const edge = Math.min(x, 31 - x, y, 39 - y);
  if (edge < 2) return { ramp: R.frame, step: BODY + (edge === 0 ? -1 : 2), height: 4, rough: 0.6 };
  if (x === 15 || x === 16 || y === 13) return { ramp: R.frame, step: BODY + 1, height: 3, rough: 0.6 };
  return null;
}

const dirty = (x: number, y: number): boolean =>
  Math.min(x - 2, 29 - x) + Math.min(y - 2, 37 - y) < 4 || y > 36;

const WINDOWS = {
  // 걷힌 커튼과 창가의 화분
  'window-lit': (x, y) => {
    const bar = sash(x, y);
    if (bar) return bar;
    const side = Math.min(x - 2, 29 - x);
    const drape = side < 4 + Math.floor(y / 9);
    const pot = y > 30 && x > 19 && x < 25;
    const leaf = Math.hypot(x - 22, (y - 26) * 0.9) + (f.hash(x >> 1, y >> 1, 3) - 0.5) * 3 < 4.6;
    if (pot || leaf) return { ramp: R.lit, step: 1, rough: 0.6, glow: 0.12 };
    if (drape) return { ramp: R.lit, step: x % 3 === 0 ? 2 : 4, rough: 0.8, glow: 0.42 };
    const away = Math.hypot(x - 14, y - 8);
    return { ramp: R.lit, step: 6, rough: 0.25, glow: away < 9 ? 0.95 : away < 18 ? 0.76 : 0.58 };
  },
  // 삐뚤게 내린 발
  'window-blind': (x, y) => {
    const bar = sash(x, y);
    if (bar) return bar;
    const end = 24 + Math.floor(x / 7);
    if (y < end)
      return {
        ramp: R.lit,
        step: y % 3 === 0 ? 2 : 4,
        height: y % 3 === 0 ? -1 : 0,
        rough: 0.7,
        glow: y % 3 ? 0.4 : 0.16,
      };
    return { ramp: R.lit, step: 5, rough: 0.25, glow: y < end + 5 ? 0.72 : 0.5 };
  },
  'window-dark': (x, y) => {
    const bar = sash(x, y);
    if (bar) return bar;
    const drape = x < 9 + Math.floor(y / 14) && y > 3;
    if (drape) return { ramp: R.signPlum, step: x % 3 === 0 ? 2 : 3, rough: 0.5 };
    return { ramp: R.glass, step: dirty(x, y) ? 5 : 3, rough: dirty(x, y) ? 0.7 : 0.12 };
  },
  // 유리가 빠져 안이 비었다. 남은 조각만 이를 드러낸다
  'window-broken': (x, y) => {
    const bar = sash(x, y);
    if (bar) return bar;
    const pane = x < 15 ? x - 2 : x - 17;
    const top = y < 13 ? y - 2 : y - 14;
    const tall = y < 13 ? 11 : 24;
    const tooth = f.hash(pane >> 1, x < 15 ? 0 : 1, y < 13 ? 5 : 6);
    const low = tall - 1 - top;
    const shard = low < 2 + tooth * 9 || pane < 1 + f.hash(y >> 2, x < 15 ? 0 : 1, 7) * 4;
    if (shard) return { ramp: R.glass, step: low < 2 ? 4 : 6, height: 1, rough: 0.2 };
    return { ramp: R.glass, step: 0, height: -6, rough: 1 };
  },
  // 널빤지로 막았다. 한 장은 비스듬하다
  'window-boarded': (x, y) => {
    const slant = Math.floor((x - 16) * 0.22);
    const cross = Math.abs(y - 20 - slant) < 4;
    const nail = (x === 3 || x === 28) && (y % 9 === 4 || cross);
    if (cross || (y % 9 < 7 && y > 1 && y < 38 && f.hash(Math.floor(y / 9), 0, 8) > 0.2)) {
      const plank = cross ? 9 : Math.floor(y / 9);
      const tone = f.hash(plank, 1, 9);
      const edge = cross ? Math.abs(y - 20 - slant) === 3 : y % 9 === 0 || y % 9 === 6;
      return {
        ramp: nail ? R.steel : R.wood,
        step: BODY + (tone > 0.6 ? 1 : tone < 0.3 ? -1 : 0) - (edge ? 2 : 0) + (nail ? 2 : 0),
        height: cross ? 6 : 4,
        rough: 0.9,
      };
    }
    return sash(x, y) ?? { ramp: R.glass, step: 1, height: -4, rough: 0.9 };
  },
} satisfies Partial<Record<Fitting, Draw>>;

/** 실외기: 둥근 그릴 안에 날개 세 장, 오른쪽은 조작판. from과 clean은 녹의 자리와 양 */
const unit =
  (shell: Ramp, from: number, clean: number): Draw =>
  (x, y) => {
    const edge = Math.min(x, 27 - x, y, 21 - y);
    if (edge === 0) return { ramp: shell, step: 2, rough: 0.6 };
    const [dx, dy] = [x - 10, y - 10.5];
    const r = Math.hypot(dx, dy);
    if (r < 9) {
      if (r > 7.8) return { ramp: R.frame, step: 5, height: 3, rough: 0.5 };
      if (r < 2) return { ramp: R.frame, step: 6, height: 3, rough: 0.5 };
      const wire = Math.floor(r) === 5 || Math.abs(dx) < 0.6 || Math.abs(dy) < 0.6;
      if (wire) return { ramp: R.frame, step: 4, height: 2, rough: 0.5 };
      const blade = (Math.atan2(dy, dx) / (Math.PI * 2) + 1 + r * 0.03) * 3;
      return { ramp: R.frame, step: blade % 1 < 0.5 ? 2 : 0, height: -4, rough: 0.9 };
    }
    const rust = f.patches(x + from, y, 32, 14) + (y > 16 ? 0.12 : 0) > clean;
    if (rust) return { ramp: R.rust, step: 4, height: -1, rough: 0.95 };
    if (x === 20) return { ramp: shell, step: 2, height: -2, rough: 0.6 };
    if (x > 21 && x < 26 && y > 12 && y % 2 === 0) return { ramp: shell, step: 2, height: -2, rough: 0.6 };
    return { ramp: shell, step: BODY - 1, rough: 0.55 };
  };

const DRAW: Readonly<Record<Fitting, Draw>> = {
  ...WINDOWS,
  door(x, y) {
    const edge = Math.min(x, 29 - x, y);
    if (edge < 2) return { ramp: R.frame, step: BODY + (edge ? 1 : -1), height: 3, rough: 0.6 };
    if (y > 9 && y < 18 && x > 9 && x < 20)
      return y === 10 || y === 17 || x === 10 || x === 19
        ? { ramp: R.frame, step: 5, height: 2, rough: 0.5 }
        : { ramp: R.glass, step: 3, height: -2, rough: 0.2 };
    if (x > 22 && x < 26 && y > 34 && y < 41) return { ramp: R.zinc, step: 7, height: 4, rough: 0.35 };
    const seam = x === 5 || x === 24 || y === 24 || y === 50;
    const worn = f.patches(x, y, 32, 11) + Math.max(0, y - 54) * 0.025;
    if (worn > 0.62) return { ramp: R.rust, step: worn > 0.72 ? 3 : 4, height: -1, rough: 0.95 };
    return { ramp: R.paint, step: BODY - 1 - (seam ? 2 : 0), height: seam ? -2 : 0, rough: 0.55 };
  },
  // 널을 세로로 댄 나무문. 위에 작은 창살
  'door-red'(x, y) {
    const edge = Math.min(x, 29 - x, y);
    if (edge < 2) return { ramp: R.wood, step: BODY + (edge ? 0 : -2), height: 3, rough: 0.8 };
    if (y > 8 && y < 24 && x > 6 && x < 23) {
      const bar = x === 7 || x === 22 || y === 9 || y === 23 || (x - 7) % 5 === 0;
      return bar
        ? { ramp: R.wood, step: 3, height: 3, rough: 0.8 }
        : { ramp: R.lit, step: 4, rough: 0.3, glow: 0.3 };
    }
    if (Math.hypot(x - 24, y - 38) < 2) return { ramp: R.sun, step: 7, height: 4, rough: 0.35 };
    const plank = Math.floor((x - 2) / 5);
    const seam = (x - 2) % 5 === 0;
    const tone = f.hash(plank, 0, 21);
    const bare = f.patches(x + 80, y, 32, 22) + Math.max(0, y - 50) * 0.02 > 0.64;
    return {
      ramp: bare ? R.wood : R.tarpRed,
      step: BODY - (seam ? 3 : 0) + (tone > 0.6 ? 0 : -1),
      height: seam ? -3 : 0,
      rough: 0.8,
    };
  },
  ac: unit(R.tile, 40, 0.64),
  'ac-old': unit(R.tarpCream, 150, 0.52),
  // 배를 내민 주름 철판과 둥근 창
  'door-grey'(x, y) {
    const edge = Math.min(x, 29 - x, y);
    if (edge < 2) return { ramp: R.frame, step: BODY + (edge ? 1 : -1), height: 3, rough: 0.6 };
    const r = Math.hypot(x - 14.5, y - 15);
    if (r < 6)
      return r > 4.4
        ? { ramp: R.steel, step: 6, height: 3, rough: 0.4 }
        : { ramp: R.glass, step: 3, height: -2, rough: 0.2 };
    if (y > 33 && y < 36 && x > 4 && x < 25) return { ramp: R.steel, step: 7, height: 5, rough: 0.35 };
    const kick = y > 54;
    const stain = f.patches(x + 160, y + 90, 32, 25) + Math.max(0, y - 40) * 0.008 > 0.66;
    if (stain) return { ramp: R.rust, step: 4, height: -1, rough: 0.95 };
    const rib = !kick && y > 38 && y % 5 === 0;
    return {
      ramp: kick ? R.steel : R.shutter,
      step: BODY - (rib ? 2 : 0),
      height: rib ? -2 : kick ? 2 : 0,
      rough: 0.5,
    };
  },
  fan(x, y) {
    const r = Math.hypot(x - 11.5, y - 11.5);
    if (r > 10.5) {
      const bolt = Math.abs(Math.abs(x - 11.5) - 9.5) < 1 && Math.abs(Math.abs(y - 11.5) - 9.5) < 1;
      return { ramp: R.zinc, step: bolt ? 6 : 3, height: bolt ? 3 : 0, rough: 0.5 };
    }
    if (r > 9) return { ramp: R.zinc, step: 5, height: 4, rough: 0.4 };
    if (r < 2.4) return { ramp: R.steel, step: 5, height: 2, rough: 0.5 };
    const blade = (Math.atan2(y - 11.5, x - 11.5) / (Math.PI * 2) + 1 + r * 0.02) * 5;
    return blade % 1 < 0.6
      ? { ramp: R.steel, step: 3, height: -2, rough: 0.6 }
      : { ramp: R.frame, step: 0, height: -6, rough: 1 };
  },
  vent(x, y) {
    const edge = Math.min(x, 21 - x, y, 15 - y);
    if (edge < 2) return { ramp: R.zinc, step: BODY + (edge ? 1 : -1), height: 3, rough: 0.5 };
    const slat = (y - 2) % 3;
    return { ramp: R.zinc, step: slat === 2 ? 0 : 3 + (slat ? 0 : 2), height: 2 - slat * 3, rough: 0.6 };
  },
  meter(x, y) {
    const edge = Math.min(x, 15 - x, y, 21 - y);
    if (edge === 0) return { ramp: R.zinc, step: 2, rough: 0.6 };
    const r = Math.hypot(x - 7.5, y - 7);
    if (r < 4.6)
      return r > 3.4
        ? { ramp: R.steel, step: 6, height: 3, rough: 0.4 }
        : { ramp: R.tile, step: x - 7 === 7 - y ? 1 : 6, height: 1, rough: 0.2 };
    if (y > 14 && y < 18 && x > 3 && x < 12) return { ramp: R.tarpRed, step: 5, height: 1, rough: 0.6 };
    return { ramp: R.zinc, step: BODY, rough: 0.55 };
  },
};

const NAMES = Object.keys(FITTINGS) as Fitting[];
const [W, H] = FITTINGS_SHEET;

export default defineAsset({
  id: 'parts/fittings',
  size: [W, H],
  maps: { relief: 0.4 },
  paint(pb, rough) {
    paintTile(pb, rough, (u, v) => {
      const name = NAMES.findLast((item) => fittingAt(item) <= u);
      if (!name) return null;
      const [w, h] = FITTINGS[name];
      const [x, y] = [u - fittingAt(name), v - (H - h)];
      return x < w && y >= 0 ? DRAW[name](x, y) : null;
    });
  },
});
