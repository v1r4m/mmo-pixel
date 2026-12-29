import { createHash } from 'node:crypto';
import type { Look } from '@caravan/shared';
import { DEFAULT_LOOKS, isLook, LOOK_SIZES, lookCode, lookFrom } from '@caravan/shared';
import { describe, expect, it } from 'vitest';
import {
  BAKE_VERSION,
  bakePalette,
  bakeSheet,
  CELL,
  CLIPS,
  columnOf,
  cutOf,
  facing,
  GLOW_SHIFT,
  RIM_BIT,
  SHEET,
  VIEWS,
} from '../src/looks/sheet.ts';
import { BUILDS, COLORS, HAIRS, OUTFITS } from '../src/looks/wardrobe.ts';

const COLUMNS = SHEET.w / CELL.w;
const at = (view: number, column: number, x: number, y: number): number =>
  ((view * CELL.h + y) * SHEET.w + column * CELL.w + x) * 2;
const sheets = DEFAULT_LOOKS.map((look) => bakeSheet(look));

/** 한 칸에서 칠해진 텍셀 */
function* solid(sheet: Uint8Array, view: number, column: number) {
  for (let y = 0; y < CELL.h; y++)
    for (let x = 0; x < CELL.w; x++) {
      const i = at(view, column, x, y);
      if (sheet[i]) yield { x, y, key: sheet[i], bits: sheet[i + 1] ?? 0 };
    }
}

describe('외형 숫자', () => {
  it('고를 수 있는 수와 옷장의 길이가 같다', () => {
    const { skin, hair, top, legs, accent } = COLORS;
    expect([BUILDS.length, HAIRS.length, OUTFITS.length]).toEqual([
      LOOK_SIZES.build,
      LOOK_SIZES.hair,
      LOOK_SIZES.outfit,
    ]);
    expect([skin, hair, top, legs, accent].map((c) => c.length)).toEqual([...LOOK_SIZES.colors]);
  });

  it('범위를 벗어난 값을 거른다', () => {
    expect(DEFAULT_LOOKS.every(isLook)).toBe(true);
    const [good] = DEFAULT_LOOKS;
    for (const bad of [
      null,
      {},
      { ...good, build: 3 },
      { ...good, hair: 0.5 },
      { ...good, outfit: -1 },
      { ...good, colors: [0, 0, 0, 0] },
      { ...good, colors: [0, 0, 0, 0, 99] },
    ])
      expect(isLook(bad)).toBe(false);
  });

  it('한 줄로 보내고 되돌린다. 망가진 줄은 외형이 아니다', () => {
    for (const look of DEFAULT_LOOKS) expect(lookFrom(lookCode(look))).toEqual(look);
    for (const bad of ['', '1.0.0.0.0.0.1', '1.0.0.0.0.0.1.2.0', '1..0.0.0.0.1.2', '9.0.0.0.0.0.1.2', 'x'])
      expect(lookFrom(bad)).toBeUndefined();
  });
});

describe('인물 시트', () => {
  it('모든 체격, 머리, 옷의 조합이 칸 안에 들어간다', { timeout: 40_000 }, () => {
    for (let build = 0; build < LOOK_SIZES.build; build++)
      for (let hair = 0; hair < LOOK_SIZES.hair; hair++)
        for (let outfit = 0; outfit < LOOK_SIZES.outfit; outfit++)
          expect(() => bakeSheet({ build, hair, outfit, colors: [0, 0, 0, 0, 0] })).not.toThrow();
  });

  it('모든 칸에 사람이 있고, 서 있는 발은 같은 줄을 딛는다', () => {
    for (const sheet of sheets)
      for (let view = 0; view < VIEWS.length; view++)
        for (let column = 0; column < COLUMNS; column++) {
          const texels = [...solid(sheet, view, column)];
          expect(texels.length).toBeGreaterThan(300);
          const low = Math.max(...texels.map(({ y }) => y));
          if (column < CLIPS.walk.start) expect(low).toBe(CELL.h - CELL.foot - 1);
          else if (column >= CLIPS.sit.start && column < CLIPS.lie.start)
            expect(Math.abs(low - (CELL.h - CELL.foot - 1))).toBeLessThan(2);
          else if (column < CLIPS.lie.start || column >= CLIPS.lean.start)
            expect(low).toBeLessThan(CELL.h - CELL.foot + 1);
        }
  });

  it('재단이 같으면 색이 달라도 시트가 같다', () => {
    const [look] = DEFAULT_LOOKS as [Look];
    const other: Look = { ...look, colors: [2, 4, 5, 3, 1] };
    expect(cutOf(other)).toBe(cutOf(look));
    expect(Buffer.compare(bakeSheet(other), sheets[0] as Uint8Array)).toBe(0);
    expect(Buffer.compare(bakePalette(other), bakePalette(look))).not.toBe(0);
  });

  it('쓰인 번호는 모두 팔레트에 있고, 얼굴은 피부색이다', () => {
    DEFAULT_LOOKS.forEach((look, i) => {
      const palette = bakePalette(look);
      const colorOf = (key: number): number =>
        ((palette[key * 4] ?? 0) << 16) | ((palette[key * 4 + 1] ?? 0) << 8) | (palette[key * 4 + 2] ?? 0);
      const used = new Set<number>();
      for (let view = 0; view < VIEWS.length; view++)
        for (const { key } of solid(sheets[i] as Uint8Array, view, 0)) used.add(key);
      for (const key of used) expect(palette[key * 4 + 3]).toBeGreaterThan(0);
      const colors = new Set([...used].map(colorOf));
      const slots = [COLORS.skin[look.colors[0]], COLORS.top[look.colors[2]], COLORS.legs[look.colors[3]]];
      for (const ramp of slots) expect(ramp?.some((c) => colors.has(c))).toBe(true);
    });
  });

  it('윤곽과 발광을 표시한다', () => {
    sheets.forEach((sheet, i) => {
      const texels = [...solid(sheet, 0, 0)];
      const key = (x: number, y: number): number => y * CELL.w + x;
      const edges = new Map<number, readonly [number, number]>();
      for (const { x, y } of texels) {
        const gone = (dx: number, dy: number): boolean => !sheet[at(0, 0, x + dx, y + dy)];
        const sides = Number(gone(1, 0)) - Number(gone(-1, 0));
        const edge = gone(1, 0) || gone(-1, 0) || gone(0, 1) || gone(0, -1);
        // 옆으로 5텍셀 안에 몸이 또 있으면 다리 사이 같은 틈이다
        const gap = sides !== 0 && [2, 3, 4, 5, 6].some((d) => !gone(sides * d, 0));
        if (edge && !gap) edges.set(key(x, y), [x, y]);
      }
      // 이어진 길이가 6텍셀이 안 되는 토막은 점선으로 보여 뺀다
      const long = (x: number, y: number): boolean => {
        const run = new Set([key(x, y)]);
        for (const k of run) {
          const [cx, cy] = edges.get(k) ?? [0, 0];
          for (const dx of [-1, 0, 1])
            for (const dy of [-1, 0, 1]) if (edges.has(key(cx + dx, cy + dy))) run.add(key(cx + dx, cy + dy));
        }
        return run.size >= 6;
      };
      for (const { x, y, bits } of texels) {
        expect((bits & RIM_BIT) !== 0).toBe(edges.has(key(x, y)) && long(x, y));
        expect(bits & 15).toBeLessThan(9);
      }
      const glows = texels.some(({ bits }) => bits >> GLOW_SHIFT > 0);
      expect(glows).toBe(Boolean(OUTFITS[DEFAULT_LOOKS[i]?.outfit ?? -1]?.glow));
    });
  });

  it('기본 외형 여섯은 윤곽만으로 서로 다르다', () => {
    const masks = sheets.map((sheet) => new Set([...solid(sheet, 0, 0)].map(({ x, y }) => y * CELL.w + x)));
    masks.forEach((a, i) => {
      for (const b of masks.slice(i + 1)) {
        const both = [...a].filter((k) => b.has(k)).length;
        expect(both / (a.size + b.size - both)).toBeLessThan(0.9);
      }
    });
  });

  it('굽는 결과가 바뀌면 BAKE_VERSION을 올려야 한다', () => {
    const hash = createHash('sha256');
    for (const sheet of sheets) hash.update(sheet);
    // 이 값이 달라졌으면 BAKE_VERSION을 올리고 새 값을 적는다. 그래야 브라우저의 옛 시트가 버려진다
    expect(`${BAKE_VERSION}:${hash.digest('hex').slice(0, 16)}`).toMatchInlineSnapshot(
      `"4:a7627e207adf30d3"`,
    );
  });
});

describe('방향과 동작', () => {
  it('여덟 방향을 다섯 줄과 좌우 반전으로 고른다', () => {
    const names = Array.from({ length: 8 }, (_, i) => {
      const { view, mirror } = facing((i * Math.PI) / 4);
      return `${VIEWS[view]?.name}${mirror ? '*' : ''}`;
    });
    expect(names).toEqual([
      'side',
      'front-side',
      'front',
      'front-side*',
      'side*',
      'back-side*',
      'back',
      'back-side',
    ]);
    expect(facing(-Math.PI / 2)).toEqual(facing((3 * Math.PI) / 2));
    expect(facing(-20 * Math.PI)).toEqual(facing(0));
  });

  it('phase는 되풀이되고 제 동작의 열을 벗어나지 않는다', () => {
    for (const clip of ['idle', 'walk', 'run'] as const) {
      const { start, frames } = CLIPS[clip];
      for (const phase of [0, 0.999999, 1, 7.5, -0.01, -1e-18]) {
        const column = columnOf(clip, phase);
        expect(column).toBeGreaterThanOrEqual(start);
        expect(column).toBeLessThan(start + frames);
      }
    }
  });
});
