/** 아이템 아이콘. 한 칸 24텍셀, 순서는 `packages/content/src/items.ts`의 ITEMS와 같다. 차 안의 가구와 같은 색을 쓴다 */
import type { ItemId } from '@caravan/content';
import { ITEM_IDS } from '@caravan/content';
import { defineAsset } from '../kit/asset.ts';
import type { Ramp } from '../kit/pixelcore.ts';
import { paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const CELL = 24;

interface Dab {
  readonly ramp: Ramp;
  readonly step: number;
}
/** 왼쪽 위에서 재는 상자를 칠한다. 나중에 칠한 것이 앞이다 */
type Fill = (x: number, y: number, w: number, h: number, ramp: Ramp, step: number) => void;

const PATCHES = [R.tarpRed, R.sun, R.paint, R.tarpCream, R.signPlum, R.leaf];

const ICONS: Readonly<Record<ItemId, (fill: Fill) => void>> = {
  bed(fill) {
    // 머리판, 베개, 조각보 이불, 서랍
    fill(1, 4, 3, 17, R.wood, 5);
    fill(1, 4, 3, 1, R.wood, 7);
    fill(4, 8, 19, 7, R.tile, 6);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 4; i++)
        fill(11 + i * 3, 8 + j * 3, 3, 3, PATCHES[(i * 2 + j * 3) % 6] ?? R.sun, 5 + ((i + j) % 2));
    fill(5, 9, 4, 4, R.tarpCream, 7);
    fill(5, 12, 4, 1, R.tarpCream, 5);
    fill(10, 8, 1, 6, R.tarpCream, 8);
    for (let i = 0; i < 4; i++) fill(11 + i * 3, 14, 3, 2, PATCHES[(i * 2 + 6) % 6] ?? R.sun, 4);
    fill(4, 14, 7, 2, R.tile, 4);
    fill(4, 16, 19, 5, R.wood, 4);
    fill(4, 16, 19, 1, R.wood, 2);
    fill(13, 17, 1, 4, R.wood, 2);
    fill(7, 18, 3, 1, R.zinc, 7);
    fill(17, 18, 3, 1, R.zinc, 7);
  },
  shelf(fill) {
    fill(4, 1, 16, 22, R.wood, 5);
    fill(4, 1, 16, 2, R.wood, 7);
    for (const y of [4, 10, 16]) fill(6, y, 12, 5, R.wood, 1);
    const books: readonly (readonly [number, number, number, Ramp])[] = [
      [6, 5, 2, R.tarpCream],
      [8, 4, 2, R.tarpRed],
      [10, 5, 1, R.sun],
      [11, 5, 2, R.paint],
      [15, 4, 2, R.leaf],
      [6, 10, 2, R.leaf],
      [8, 11, 2, R.tarpRed],
      [6, 17, 1, R.sun],
      [7, 16, 2, R.paint],
      [9, 17, 2, R.tarpCream],
      [13, 16, 2, R.tarpRed],
      [15, 17, 2, R.signPlum],
    ];
    for (const [x, y, w, ramp] of books) {
      const bottom = y < 9 ? 9 : y < 15 ? 15 : 21;
      fill(x, y, w, bottom - y, ramp, 5);
      fill(x, y + 1, w, 1, ramp, 7);
    }
    // 가운데 칸의 작은 상자
    fill(12, 11, 5, 4, R.sun, 5);
    fill(12, 11, 5, 1, R.sun, 7);
    fill(14, 13, 1, 1, R.sun, 2);
  },
  stove(fill) {
    // 화덕과 수납장, 위에 주전자
    fill(1, 9, 11, 4, R.zinc, 5);
    fill(12, 9, 11, 4, R.wood, 6);
    fill(1, 12, 22, 1, R.wood, 3);
    fill(14, 10, 6, 2, R.zinc, 3);
    fill(14, 10, 6, 1, R.zinc, 7);
    fill(1, 13, 11, 9, R.frame, 5);
    fill(3, 14, 2, 1, R.zinc, 8);
    fill(6, 14, 2, 1, R.zinc, 8);
    fill(9, 14, 1, 1, R.zinc, 8);
    fill(3, 16, 7, 5, R.zinc, 6);
    fill(4, 17, 5, 3, R.frame, 1);
    fill(4, 19, 5, 1, R.lit, 7);
    fill(5, 18, 2, 1, R.lit, 5);
    fill(8, 18, 1, 1, R.lit, 5);
    fill(12, 13, 11, 9, R.paint, 5);
    fill(17, 13, 1, 9, R.paint, 2);
    fill(12, 21, 11, 1, R.paint, 2);
    fill(15, 15, 1, 3, R.zinc, 7);
    fill(19, 15, 1, 3, R.zinc, 7);
    fill(4, 4, 5, 1, R.frame, 5);
    fill(3, 5, 1, 2, R.frame, 5);
    fill(9, 5, 1, 2, R.frame, 5);
    fill(4, 6, 5, 1, R.tarpRed, 7);
    fill(3, 7, 7, 3, R.tarpRed, 5);
    fill(4, 7, 1, 2, R.tarpRed, 8);
    fill(10, 7, 1, 1, R.tarpRed, 6);
    fill(4, 10, 5, 1, R.tarpRed, 3);
  },
  fridge(fill) {
    fill(5, 1, 14, 22, R.tile, 5);
    fill(5, 1, 14, 3, R.tile, 7);
    fill(18, 4, 1, 18, R.tile, 3);
    fill(5, 10, 14, 1, R.tile, 1);
    fill(5, 11, 13, 1, R.tile, 6);
    fill(5, 22, 14, 1, R.frame, 2);
    fill(7, 6, 1, 3, R.zinc, 2);
    fill(7, 13, 1, 5, R.zinc, 2);
    fill(11, 6, 2, 2, R.tarpRed, 5);
    fill(14, 7, 3, 2, R.sun, 5);
    fill(11, 13, 5, 6, R.tarpCream, 7);
    fill(12, 14, 3, 1, R.tarpCream, 3);
    fill(12, 16, 2, 1, R.tarpCream, 3);
  },
  lamp(fill) {
    fill(9, 2, 6, 2, R.lit, 8);
    fill(8, 4, 8, 3, R.lit, 7);
    fill(7, 7, 10, 2, R.lit, 7);
    fill(7, 9, 10, 1, R.lit, 5);
    // 주름
    fill(10, 3, 1, 6, R.lit, 6);
    fill(13, 3, 1, 6, R.lit, 6);
    fill(11, 10, 2, 11, R.sun, 5);
    fill(11, 10, 1, 11, R.sun, 6);
    fill(15, 10, 1, 3, R.zinc, 6);
    fill(8, 20, 8, 1, R.sun, 6);
    fill(7, 21, 10, 1, R.sun, 4);
  },
  sofa(fill) {
    fill(3, 5, 18, 9, R.paint, 5);
    fill(3, 5, 18, 2, R.paint, 7);
    // 골진 천
    for (const x of [5, 8, 11, 14, 17]) fill(x, 7, 1, 7, R.paint, 4);
    fill(12, 6, 1, 8, R.paint, 2);
    fill(4, 13, 16, 3, R.paint, 7);
    fill(12, 13, 1, 6, R.paint, 3);
    fill(4, 16, 16, 3, R.paint, 4);
    fill(1, 10, 4, 9, R.paint, 5);
    fill(1, 10, 4, 2, R.paint, 8);
    fill(19, 10, 4, 9, R.paint, 5);
    fill(19, 10, 4, 2, R.paint, 8);
    fill(4, 12, 1, 7, R.paint, 3);
    fill(19, 12, 1, 7, R.paint, 3);
    fill(14, 9, 5, 5, R.sun, 5);
    fill(14, 9, 5, 1, R.sun, 7);
    fill(16, 11, 1, 1, R.sun, 8);
    fill(2, 19, 2, 2, R.wood, 4);
    fill(20, 19, 2, 2, R.wood, 4);
  },
  table(fill) {
    fill(1, 10, 22, 5, R.wood, 6);
    fill(1, 10, 22, 1, R.wood, 7);
    fill(4, 12, 7, 1, R.wood, 5);
    fill(14, 13, 6, 1, R.wood, 5);
    fill(1, 15, 22, 2, R.wood, 4);
    fill(2, 17, 2, 5, R.wood, 5);
    fill(20, 17, 2, 5, R.wood, 5);
    fill(6, 17, 1, 3, R.wood, 2);
    fill(17, 17, 1, 3, R.wood, 2);
  },
  chest(fill) {
    fill(2, 6, 20, 6, R.signOlive, 6);
    fill(2, 6, 20, 1, R.signOlive, 8);
    fill(2, 12, 20, 10, R.signOlive, 4);
    fill(2, 12, 20, 1, R.signOlive, 1);
    fill(2, 21, 20, 1, R.signOlive, 2);
    for (const x of [5, 17]) {
      fill(x, 6, 2, 6, R.sun, 5);
      fill(x, 6, 2, 1, R.sun, 7);
      fill(x, 13, 2, 9, R.sun, 3);
    }
    for (const x of [2, 20]) {
      fill(x, 19, 2, 3, R.zinc, 6);
      fill(x, 13, 2, 1, R.zinc, 6);
    }
    fill(10, 11, 4, 5, R.sun, 6);
    fill(10, 11, 4, 1, R.sun, 8);
    fill(11, 13, 2, 2, R.sun, 1);
  },
  globe(fill) {
    // 놋쇠 테에 끼운 공과 나무 받침
    fill(15, 3, 3, 2, R.sun, 6);
    fill(18, 5, 2, 9, R.sun, 6);
    fill(15, 14, 3, 2, R.sun, 4);
    fill(7, 3, 8, 13, R.paint, 5);
    fill(5, 5, 12, 9, R.paint, 5);
    fill(4, 7, 14, 5, R.paint, 5);
    fill(7, 4, 4, 2, R.paint, 7);
    fill(6, 6, 5, 3, R.leaf, 6);
    fill(8, 9, 3, 3, R.leaf, 5);
    fill(13, 8, 4, 4, R.leaf, 5);
    fill(13, 7, 2, 1, R.leaf, 6);
    fill(7, 14, 7, 2, R.paint, 3);
    fill(10, 16, 2, 3, R.wood, 5);
    fill(6, 19, 10, 2, R.wood, 6);
    fill(6, 21, 10, 1, R.wood, 3);
  },
  radio(fill) {
    fill(18, 1, 1, 7, R.zinc, 7);
    fill(2, 8, 20, 12, R.wood, 5);
    fill(2, 8, 20, 1, R.wood, 7);
    fill(2, 19, 20, 1, R.wood, 3);
    // 스피커의 그물과 불 켜진 눈금판
    fill(4, 10, 8, 8, R.wood, 1);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) fill(4 + i * 2 + (j % 2), 10 + j * 2, 1, 1, R.wood, 4);
    fill(14, 10, 6, 3, R.lit, 7);
    fill(16, 10, 1, 3, R.tarpRed, 5);
    fill(14, 15, 2, 2, R.tarpCream, 7);
    fill(18, 15, 2, 2, R.tarpCream, 7);
    fill(4, 20, 2, 1, R.frame, 3);
    fill(18, 20, 2, 1, R.frame, 3);
  },
  tea(fill) {
    // 머그잔과 풀잎을 올린 국수 그릇
    fill(2, 9, 6, 10, R.tarpRed, 5);
    fill(2, 9, 6, 1, R.tarpRed, 8);
    fill(2, 10, 1, 8, R.tarpRed, 7);
    fill(8, 11, 1, 1, R.tarpRed, 5);
    fill(9, 11, 1, 5, R.tarpRed, 4);
    fill(8, 15, 1, 1, R.tarpRed, 4);
    fill(12, 8, 9, 2, R.leaf, 6);
    fill(14, 7, 4, 1, R.sun, 7);
    fill(11, 10, 12, 3, R.tile, 7);
    fill(12, 13, 10, 3, R.tile, 6);
    fill(14, 16, 6, 3, R.tile, 4);
    fill(4, 5, 1, 2, R.tile, 5);
    fill(5, 3, 1, 2, R.tile, 4);
  },
  cards(fill) {
    // 엽서 석 장
    const card = (x: number, y: number, ramp: Ramp): void => {
      fill(x, y, 11, 9, R.tarpCream, 7);
      fill(x + 1, y + 1, 9, 4, ramp, 6);
      fill(x + 1, y + 5, 9, 3, ramp, 3);
    };
    card(1, 3, R.signNavy);
    card(12, 6, R.leaf);
    card(5, 13, R.tarpRed);
    fill(14, 7, 2, 2, R.sun, 7);
  },
};

/** 어두운 칸에서도 덩어리가 보이게 둘레에 한 텍셀을 두른다 */
function drawn(id: ItemId): readonly (Dab | undefined)[] {
  const cell: (Dab | undefined)[] = Array(CELL * CELL).fill(undefined);
  ICONS[id]((x, y, w, h, ramp, step) => {
    if (x < 1 || y < 1 || x + w > CELL - 1 || y + h > CELL - 1)
      throw new Error(`${id}: 둘레를 두를 자리가 없다`);
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) cell[v * CELL + u] = { ramp, step };
  });
  return cell.map((dab, i) => {
    if (dab) return dab;
    const u = i % CELL;
    const beside = [u > 0 && cell[i - 1], u < CELL - 1 && cell[i + 1], cell[i - CELL], cell[i + CELL]];
    return beside.some(Boolean) ? { ramp: R.frame, step: 0 } : undefined;
  });
}
const cells = ITEM_IDS.map(drawn);

export default defineAsset({
  id: 'ui/items',
  size: [CELL * cells.length, CELL],
  paint(pb, rough) {
    paintTile(pb, rough, (u, v) => {
      const dab = cells[Math.floor(u / CELL)]?.[v * CELL + (u % CELL)];
      return dab ? { ...dab, rough: 1 } : null;
    });
  },
});
