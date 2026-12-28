/** 감정표현 여덟 가지. 한 칸 16텍셀, 순서는 `packages/shared/src/chat.ts`의 EMOTES와 같다. 어두운 말풍선 위에 놓인다 */
import { defineAsset } from '../kit/asset.ts';
import type { Texel } from '../kit/tile.ts';
import { paintTile } from '../kit/tile.ts';
import { RAMPS as R } from '../ramps.ts';

const CELL = 16;
const INKS: Readonly<Record<string, Pick<Texel, 'ramp' | 'step'>>> = {
  a: { ramp: R.sun, step: 5 },
  b: { ramp: R.sun, step: 7 },
  c: { ramp: R.sun, step: 8 },
  k: { ramp: R.wood, step: 1 },
  r: { ramp: R.tarpRed, step: 4 },
  s: { ramp: R.tarpRed, step: 6 },
  t: { ramp: R.tarpRed, step: 8 },
  u: { ramp: R.paint, step: 5 },
  v: { ramp: R.paint, step: 7 },
  w: { ramp: R.tarpCream, step: 8 },
};

const HELLO = `
......bb.......
...bb.cb.bb....
...cb.cb.cb....
v..cb.cb.cb.bb.
...cb.cb.cb.cb.
.v.cb.cb.cb.cb.
...cbbcbbcbbcb.
bb.cccccccccba.
cbbcccccccccba.
.cbccccccccbba.
..ccccccccccba.
..acccccccbba..
...abccccbba...
....aaaaaa.....`;
const LAUGH = `
....bbbbbb.....
..bbccccccbb...
.bccccccccccb..
.bcckccccckcb..
bcckckccckckcb.
bcccccccccccca.
bsscccccccccsa.
bccwwwwwwwwcca.
bcckwwwwwwkcca.
.bckrrrrrrkca..
.bcckssssskca..
..bacckkkcaa...
....aaaaaa.....`;
const SURPRISE = `
.ttt.
tssst
tssst
tssst
tsssr
.ssr.
.ssr.
.ssr.
.ssr.
..r..
.....
.tt..
tssr.
tssr.
.rr..`;
const WONDER = `
..vvvvv...
.vvvvvvv..
vvvu.uvvv.
vvu...vvv.
......vvu.
.....vvvu.
....vvvu..
...vvvu...
...vvu....
...vvu....
..........
...vv.....
..vvvu....
..vvvu....
...uu.....`;
const LOVE = `
..sss...sss..
.sttss.sssss.
sttssssssssss
stsssssssssss
sssssssssssss
ssssssssssssr
sssssssssssrr
.sssssssssrr.
..sssssssrr..
...sssssrr...
....sssrr....
.....srr.....
......r......`;
const SLEEPY = `
.......wwwwwww
.......wwwwwww
...........ww.
..........ww..
.........ww...
........ww....
.......wwwwwww
.vvvvv.wwwwwww
....vv........
...vv.........
..vv..........
.vvvvv........`;
const HUM = `
.....bbbbbbbb.
.....cccccccb.
.....cbbbbbcb.
.....cb....cb.
.....cb....cb.
.....cb....cb.
.....cb....cb.
.....cb....cb.
.....cb.bbbcb.
..bbbcbbccccb.
.bccccbbccccb.
.bccccb.bbba..
.bbbba........`;
const SAD = `
....uuuuuu.....
..uuvvvvvvuu...
.uvvvvvvvvvvu..
.uvkkvvvvkkvu..
uvkvvvvvvvvkvu.
uvvvkvvvvkvvvu.
uvvvkvvvvkvvvu.
uvwvvvvvvvvvvu.
uwwwvvkkkvvvvu.
.wwwvkvvvkvvu..
.wwwkvvvvvkvu..
..wuvvvvvvuu...
....uuuuuu.....`;

const cells = [HELLO, LAUGH, SURPRISE, WONDER, LOVE, SLEEPY, HUM, SAD].map((art) => {
  const rows = art.trim().split('\n');
  const w = Math.max(...rows.map((row) => row.length));
  if (w > CELL || rows.length > CELL) throw new Error(`감정표현이 칸보다 크다: ${w}×${rows.length}`);
  return { rows, left: Math.floor((CELL - w) / 2), top: Math.floor((CELL - rows.length) / 2) };
});

export default defineAsset({
  id: 'ui/emotes',
  size: [CELL * cells.length, CELL],
  paint(pb, rough) {
    paintTile(pb, rough, (u, v) => {
      const cell = cells[Math.floor(u / CELL)];
      const letter = cell?.rows[v - cell.top]?.[(u % CELL) - cell.left];
      const ink = letter && INKS[letter];
      return ink ? { ...ink, rough: 1 } : null;
    });
  },
});
