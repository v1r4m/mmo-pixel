import { CAMPER } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Person } from '../src/looks/people.ts';
import { CELL, PALETTE_SIZE, SHEET } from '../src/looks/sheet.ts';
import type { Pane } from '../src/world/shade.ts';
import { cast, codeOf, PANE, paneOf, shadowOf } from '../src/world/shade.ts';

/** 모든 칸이 꽉 찬 사람 */
const sheets = new Uint8Array(SHEET.w * SHEET.h * 2).fill(1);
const palettes = new Uint8Array(PALETTE_SIZE * 4).fill(200);
const person = (over: Partial<Person>): Person => ({
  worn: { layer: 0, row: 0 },
  ...{ x: 0, y: 17 / 32, z: -1.5, heading: 0, clip: 'idle', phase: 0 },
  ...over,
});
const [width, height] = CAMPER.size;
/** 한 가지 밝기로 채운 발광 그림 */
const glow = (lit: number) => ({
  ...{ width, height },
  data: new Uint8ClampedArray(width * height * 4).fill(lit),
});
const all = paneOf(glow(200));
const drawn = (over: Partial<Person>, pane: Pane = all, at = 0): Uint8Array => {
  const out = new Uint8Array(PANE.w * PANE.h * 4).fill(9);
  cast([shadowOf(person(over), at)], { sheets, palettes }, pane, out);
  return out.filter((_, i) => i % 4 === 0);
};
/** 그늘이 진 가장 왼쪽 열 */
const left = (out: Uint8Array): number =>
  Math.min(...Array.from(out, (dark, i) => (dark ? i % PANE.w : PANE.w)));

test('그늘은 유리와 천에 지고 창틀과 벽에는 지지 않는다. 천에는 이목구비가 비치지 않는다', () => {
  const most = (lit: number): number => Math.max(...drawn({ x: -1 }, paneOf(glow(lit))));
  expect([most(0), most(94), most(200)]).toEqual([0, 255, 255]);
  const tone = (lit: number): number => {
    const out = new Uint8Array(PANE.w * PANE.h * 4);
    cast([shadowOf(person({ x: -1 }), 0)], { sheets, palettes }, paneOf(glow(lit)), out);
    return Math.max(...out.filter((_, i) => i % 4 === 2));
  };
  expect(tone(94)).toBe(0);
  expect(tone(200)).toBe(255);
  // 그림의 가장자리는 비어 있어야 창 밖으로 번지지 않는다
  const out = drawn({ x: -1 });
  for (let u = 0; u < PANE.w; u++) expect([out[u], out[(PANE.h - 1) * PANE.w + u]]).toEqual([0, 0]);
});

test('사람이 옮긴 만큼 그늘도 옮겨지고, 차가 선 자리와는 무관하다', () => {
  const from = left(drawn({ x: -1 }));
  expect(left(drawn({ x: -1 + 5 / 32 }))).toBe(from + 5);
  expect(drawn({ x: 39 }, all, 40)).toEqual(drawn({ x: -1 }));
  // 왼쪽을 보면 뒤집힌 그림이 같은 자리에 선다: 몸의 축은 칸의 32번 텍셀이다
  expect(left(drawn({ x: -1, heading: Math.PI }))).toBe(from + 1);
  expect(CELL.w / 2).toBe(32);
});

test('창이 없는 곳의 사람은 비치지 않고, 바뀔 때만 다른 그림이다', () => {
  expect(Math.max(...drawn({ x: 3.5 }))).toBe(0);
  const code = (over: Partial<Person>): string => codeOf([shadowOf(person(over), 0)]);
  expect(code({ x: 0.001 })).toBe(code({}));
  expect(code({ x: 0.05 })).not.toBe(code({}));
  expect(code({ clip: 'sit' })).not.toBe(code({}));
});

test('덩어리진 살림은 사람 앞에 남고, 가는 끈과 잎은 사람과 겹치면 비운다', () => {
  const sheet = glow(200);
  const dark = (u: number, y: number): void => {
    sheet.data[((height - 1 - y) * width + u) * 4] = 24;
  };
  for (const y of [55, 56, 57]) for (const u of [110, 111, 112]) dark(u, y);
  for (const y of [60, 61, 62]) dark(116, y);
  const { things } = paneOf(sheet);
  const at = (u: number, y: number): number | undefined => things[(y - PANE.y) * PANE.w + u - PANE.x];
  expect([at(110, 55), at(112, 57), at(116, 61), at(114, 57)]).toEqual([1, 1, 2, 0]);
});
