/** 창에 비친 사람. 안의 불빛이 등 뒤에서 비쳐 창의 밝은 바탕에 몸의 그늘이 진다 */
import type { Sheet } from '@caravan/shared';
import { CAMPER, ROOM, TEXELS_PER_METER } from '@caravan/shared';
import type { Person } from '../looks/people.ts';
import { CELL, columnOf, facing, PALETTE_SIZE, SHEET } from '../looks/sheet.ts';

const { bed: BED, kitchen: KITCHEN } = CAMPER.windows;
const { door: DOOR } = CAMPER;
/** 옆면 그림에서 그늘이 지는 네모, 텍셀. 침대 창부터 문의 둥근 창까지. 가장자리 한 줄은 늘 비어 있다 */
export const PANE = { x: BED.x - 2, y: KITCHEN.y - 2, w: DOOR.x + DOOR.w + 4 - BED.x, h: 28 } as const;

/** 옆면의 발광 그림에서 창의 바탕, 커튼, 창턱의 살림을 가르는 밝기. 창틀과 벽은 빛나지 않는다 */
const [WALL, CLOTH, THINGS] = [165, 75, 10];
/** 창 한 벌에서 그늘이 앉는 자리. 줄은 아래부터 */
export interface Pane {
  /** 유리나 천이라 그늘이 지는 자리. 창틀과 벽은 0 */
  readonly body: Uint8Array;
  /** 커튼과 가림천. 그림자놀이처럼 이목구비 없는 그늘만 진다 */
  readonly cloth: Uint8Array;
  /** 0 빈 곳, 1 덩어리진 살림, 2 잎과 끈처럼 성긴 것. 성긴 것은 사람과 겹치면 비운다 */
  readonly things: Uint8Array;
}

export function paneOf({ width, height, data }: Sheet): Pane {
  const size = PANE.w * PANE.h;
  const pane = { body: new Uint8Array(size), cloth: new Uint8Array(size), things: new Uint8Array(size) };
  const litAt = (u: number, v: number): number =>
    data[((height - 1 - PANE.y - v) * width + PANE.x + u) * 4] ?? 0;
  const thing = (u: number, v: number): boolean => litAt(u, v) > THINGS && litAt(u, v) <= CLOTH;
  for (let v = 1; v < PANE.h - 1; v++)
    for (let u = 1; u < PANE.w - 1; u++) {
      const [lit, at] = [litAt(u, v), v * PANE.w + u];
      pane.body[at] = Number(lit > THINGS);
      pane.cloth[at] = Number(lit > CLOTH && lit <= WALL);
      if (!thing(u, v)) continue;
      // 2×2로 꽉 찬 데가 하나도 걸치지 않으면 성긴 것이다
      const solid = [-1, 0].some((dv) =>
        [-1, 0].some((du) => [0, 1].every((y) => [0, 1].every((x) => thing(u + du + x, v + dv + y)))),
      );
      pane.things[at] = solid ? 1 : 2;
    }
  return pane;
}

/** 창에 비칠 한 사람. 단위는 텍셀 */
export interface Shadow {
  readonly layer: number;
  /** 색표의 줄 */
  readonly row: number;
  readonly view: number;
  readonly column: number;
  readonly mirror: boolean;
  /** 몸의 가운데, 옆면 그림의 자리 */
  readonly u: number;
  /** 바닥에 선 사람보다 올라간 높이 */
  readonly up: number;
}

/** 선 사람의 정수리가 오는 높이, 옆면 그림의 텍셀. 가림천 아랫단에 걸쳐 얼굴은 유리에, 어깨는 창턱 위에 놓인다 */
const CROWN = 69;
/** 앉은 사람은 창턱 아래로 숨으므로 머리와 어깨가 보일 만큼 올린다, 텍셀 */
const SEATED = 9;
/** 정수리에서 턱까지, 텍셀. 그 아래는 옷 색과 상관없이 한 덩어리의 어둠이다 */
const HEAD = 15;

/** at은 차의 원점이 선 x */
export function shadowOf({ worn, x, y, heading, clip, phase }: Person, at: number): Shadow {
  const { view, mirror } = facing(heading);
  const low = clip === 'sit' || clip === 'recline' || clip === 'lie';
  return {
    layer: worn.layer,
    row: worn.row,
    view,
    column: columnOf(clip, phase),
    mirror,
    u: Math.round((x - at) * TEXELS_PER_METER + CAMPER.size[0] / 2),
    up: Math.round(Math.max(0, y * TEXELS_PER_METER - ROOM.floor)) + (low ? SEATED : 0),
  };
}

/** `LookBank`의 픽셀. 시트는 층마다, 색표는 줄마다 이어져 있다 */
export interface Wardrobe {
  readonly sheets: Uint8Array;
  readonly palettes: Uint8Array;
}

/** 어둠 속에서도 얼굴과 머리와 옷이 갈릴 만큼만 남기는 밝기, 세 단계 */
function dimmed(palettes: Uint8Array, at: number): number {
  const [r = 0, g = 0, b = 0] = palettes.subarray(at, at + 3);
  const lit = r * 0.3 + g * 0.59 + b * 0.11;
  return lit > 135 ? 255 : lit > 75 ? 110 : 0;
}

/** 칸에서 몸이 시작하는 줄 */
function topOf(sheets: Uint8Array, from: number): number {
  for (let row = 0; row < CELL.h; row++)
    for (let i = 0; i < CELL.w; i++) if (sheets[(from + row * SHEET.w + i) * 2]) return row;
  return 0;
}

/** 텍셀마다 넷씩 out에 적는다, 0..255: 몸의 색, 막힌 빛, 몸의 밝기, 살림을 비운 자리 */
export function cast(
  shadows: readonly Shadow[],
  { sheets, palettes }: Wardrobe,
  { body, cloth, things }: Pane,
  out: Uint8Array,
): void {
  out.fill(0);
  for (const { layer, row: dye, view, column, mirror, u, up } of shadows) {
    const sheet = layer * SHEET.h * SHEET.w;
    const from = sheet + view * CELL.h * SHEET.w + column * CELL.w;
    // 가만히 선 그림의 정수리로 맞춘다. 걸을 때의 들썩임은 남는다
    const crown = topOf(sheets, sheet);
    const chin = topOf(sheets, from) + HEAD;
    for (let row = 0; row < CELL.h - CELL.foot; row++) {
      const py = CROWN + up + crown - row - PANE.y;
      if (py < 1 || py >= PANE.h - 1) continue;
      const colors = Array.from({ length: CELL.w }, (_, i) => sheets[(from + row * SHEET.w + i) * 2] ?? 0);
      const [left, right] = [colors.findIndex(Boolean), colors.findLastIndex(Boolean)];
      for (let i = Math.max(0, left); i <= right; i++) {
        const color = colors[i] ?? 0;
        // 팔과 몸 사이의 틈은 메운다. 불빛이 새면 구멍으로 보인다
        if (!color && row < chin) continue;
        const px = u + (mirror ? CELL.w / 2 - i : i - CELL.w / 2) - PANE.x;
        if (px < 1 || px >= PANE.w - 1) continue;
        const at = py * PANE.w + px;
        // 큰 살림에 닿은 자리는 밝은 한 줄로 떼어 놓는다. 살림보다 밝은 색이라 살림의 색은 그대로 남는다
        const beside = [0, 1, -1, PANE.w, -PANE.w].some((by) => things[at + by] === 1);
        const flat = row >= chin || cloth[at];
        out[at * 4] = body[at] ? 255 : 0;
        out[at * 4 + 1] = 255;
        out[at * 4 + 2] = beside ? 255 : flat ? 0 : dimmed(palettes, (dye * PALETTE_SIZE + color) * 4);
        out[at * 4 + 3] = things[at] === 2 ? 255 : 0;
      }
    }
  }
}

/** 같은 그늘이면 같은 글. 바뀔 때만 다시 그린다 */
export const codeOf = (shadows: readonly Shadow[]): string =>
  shadows.map((one) => Object.values(one).join()).join(';');

/** 혼자 걷는 견본에서 차 안에 있는 사람들. 자리는 차의 원점에서 잰다, m */
export const LODGERS: readonly (Pick<Person, 'x' | 'z' | 'heading' | 'clip'> & { readonly look: number })[] =
  [
    { look: 1, x: -0.8, z: -1.2, heading: 0, clip: 'idle' },
    { look: 2, x: -3.38, z: -1.4, heading: Math.PI, clip: 'walk' },
    { look: 3, x: -0.75, z: -1.6, heading: Math.PI, clip: 'idle' },
    { look: 4, x: -3.4, z: -1.1, heading: Math.PI / 4, clip: 'idle' },
    { look: 0, x: -0.9, z: -0.9, heading: 0, clip: 'walk' },
    { look: 5, x: 0.75, z: -0.8, heading: Math.PI / 2, clip: 'idle' },
  ];
