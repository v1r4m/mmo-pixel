/** 물네온 거리의 간판 10종. 상호는 모두 지어낸 것이다. 32텍셀 = 1m */
import { arc } from '../kit/hangul.ts';
import { neonSign } from '../kit/neon.ts';
import { RAMPS as R } from '../ramps.ts';

const round = (cx: number, cy: number, r: number) => (u: number, v: number) =>
  Math.hypot(u + 0.5 - cx, v + 0.5 - cy) < r;
/** 귀퉁이를 접은 판 */
const clipped = (w: number, h: number, c: number) => (u: number, v: number) =>
  u >= 0 && v >= 0 && u < w && v < h && Math.min(u, w - 1 - u) + Math.min(v, h - 1 - v) >= c;

export default [
  // 물그림자여관: 세로 간판. '자'가 접촉 불량
  ...neonSign({
    id: 'inn',
    size: [48, 188],
    seed: 1,
    board: R.signPlum,
    inside: clipped(48, 188, 6),
    draw: (n) =>
      n
        .text('물그림자여관', [11, 9], 25, 'pink', { down: true, gap: 4, dim: [3] })
        .line(
          [
            [5, 10],
            [5, 178],
          ],
          'cyan',
        )
        .line(
          [
            [43, 10],
            [43, 178],
          ],
          'cyan',
        ),
  }),
  // 세번째달국수: 그릇과 김
  ...neonSign({
    id: 'noodle',
    size: [160, 68],
    seed: 2,
    board: R.signOlive,
    draw: (n) =>
      n
        .curve(arc(31, 34, 21, 21, 0, 0.5), 'warm')
        .line(
          [
            [8, 34],
            [54, 34],
          ],
          'warm',
        )
        .line(
          [
            [23, 58],
            [39, 58],
          ],
          'warm',
        )
        .line(
          [
            [41, 30],
            [54, 9],
          ],
          'pink',
        )
        .line(
          [
            [36, 30],
            [47, 9],
          ],
          'pink',
        )
        .curve(
          [
            [18, 29],
            [15, 23],
            [19, 18],
            [16, 11],
          ],
          'warm',
          1,
        )
        .curve(
          [
            [27, 29],
            [24, 23],
            [28, 18],
            [25, 11],
          ],
          'warm',
          1,
        )
        .text('세번째달', [63, 6], 21, 'pink', { gap: 3, thin: true })
        .text('국수', [72, 31], 29, 'warm', { gap: 12 }),
  }),
  // 약: 십자 판
  ...neonSign({
    id: 'pharmacy',
    size: [64, 64],
    seed: 3,
    board: R.signNavy,
    inside: (u, v) => u >= 0 && v >= 0 && u < 64 && v < 64 && ((u >= 14 && u < 50) || (v >= 14 && v < 50)),
    draw: (n) =>
      n
        .line(
          [
            [18, 4],
            [46, 4],
            [46, 18],
            [60, 18],
            [60, 46],
            [46, 46],
            [46, 60],
            [18, 60],
            [18, 46],
            [4, 46],
            [4, 18],
            [18, 18],
            [18, 4],
          ],
          'cyan',
        )
        .text('약', [22, 21], 21, 'cyan'),
  }),
  // 고장난별: 전파사. 전파가 차례로 퍼진다
  ...neonSign({
    id: 'radio',
    size: [132, 44],
    seed: 4,
    board: R.signNavy,
    draw: (n) => {
      const star = Array.from({ length: 11 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 4.5 : 11;
        return [18 + Math.cos(a) * r, 23 + Math.sin(a) * r] as const;
      });
      n.curve(star, 'pink')
        .curve(arc(18, 22, 16, 16, -0.11, 0.11), 'cyan', 1)
        .curve(arc(18, 22, 22, 22, -0.11, 0.11), 'cyan', 2)
        .text('별전파사', [47, 11], 17, 'cyan', { gap: 4, dim: [0], dimGroup: 3 });
    },
  }),
  // 고래탕: 판 없이 관만. 물줄기가 솟는다
  ...neonSign({
    id: 'whale',
    size: [136, 80],
    seed: 5,
    draw: (n) =>
      n
        .curve(
          [
            [8, 48],
            [10, 36],
            [20, 26],
            [36, 22],
            [54, 24],
            [72, 34],
            [88, 44],
            [102, 44],
            [110, 34],
            [106, 22],
            [96, 16],
            [108, 14],
            [116, 22],
            [126, 14],
            [132, 18],
            [126, 30],
            [120, 44],
            [108, 58],
            [90, 68],
            [60, 72],
            [30, 70],
            [14, 62],
            [8, 48],
          ],
          'cyan',
        )
        .curve(arc(24, 42, 1.4, 1.4), 'cyan')
        .curve(
          [
            [10, 54],
            [22, 58],
            [27, 57],
          ],
          'cyan',
        )
        .curve(
          [
            [40, 18],
            [40, 10],
            [34, 5],
            [28, 8],
          ],
          'cyan',
          1,
        )
        .curve(
          [
            [42, 18],
            [42, 10],
            [48, 5],
            [54, 8],
          ],
          'cyan',
          1,
        )
        .text('고래탕', [35, 45], 17, 'pink', { gap: 4 }),
  }),
  // 뭐든고침
  ...neonSign({
    id: 'repair',
    size: [140, 42],
    seed: 6,
    board: R.signNavy,
    inside: clipped(140, 42, 5),
    draw: (n) =>
      n
        .text('뭐든고침', [8, 11], 20, 'cyan', { gap: 5 })
        // 렌치: 오른쪽 위로 벌린 집게와 곧은 자루
        .curve(arc(126, 14, 8, 8, 0, 0.75), 'warm')
        .curve(
          [
            [134, 14],
            [127, 17],
            [122, 12],
            [126, 6],
          ],
          'warm',
        )
        .curve(
          [
            [118, 17],
            [109, 29],
            [114, 34],
            [124, 22],
          ],
          'warm',
        ),
  }),
  // 쉬어가: 화살표가 차례로 켜진다
  ...neonSign({
    id: 'rest',
    size: [128, 44],
    seed: 7,
    board: R.signPlum,
    inside: (u, v) =>
      u >= 0 && v >= 0 && v < 44 && (u < 106 ? v >= 3 && v < 41 : u - 106 < 22 - Math.abs(v - 21.5)),
    draw: (n) =>
      n
        .text('쉬어가', [8, 12], 20, 'pink', { gap: 5 })
        .line(
          [
            [84, 13],
            [92, 22],
            [84, 31],
          ],
          'warm',
          1,
        )
        .line(
          [
            [95, 13],
            [103, 22],
            [95, 31],
          ],
          'warm',
          2,
        )
        .line(
          [
            [106, 13],
            [114, 22],
            [106, 31],
          ],
          'warm',
          3,
        ),
  }),
  // 물고기: 관만. 물방울이 차례로 떠오른다
  ...neonSign({
    id: 'fish',
    size: [104, 44],
    seed: 8,
    draw: (n) => {
      const at = (points: readonly (readonly [number, number])[]) =>
        points.map(([x, y]) => [x + 20, y] as const);
      n.curve(
        at([
          [6, 23],
          [16, 13],
          [30, 8],
          [44, 12],
          [56, 22],
          [44, 32],
          [30, 36],
          [16, 32],
          [6, 23],
        ]),
        'cyan',
      )
        .curve(
          at([
            [57, 22],
            [70, 8],
            [78, 6],
            [72, 22],
            [76, 36],
            [68, 34],
            [57, 22],
          ]),
          'cyan',
        )
        .curve(arc(36, 21, 1.4, 1.4), 'cyan')
        .curve(arc(36, 22, 11, 11, -0.13, 0.13), 'cyan')
        .curve(
          at([
            [36, 16],
            [40, 22],
            [36, 28],
          ]),
          'pink',
        )
        .curve(
          at([
            [44, 17],
            [48, 22],
            [44, 27],
          ]),
          'pink',
        )
        .curve(arc(20, 16, 2.5, 2.5), 'cyan', 1)
        .curve(arc(13, 10, 3, 3), 'cyan', 2)
        .curve(arc(6, 5, 3.2, 3.2), 'cyan', 3);
    },
  }),
  // 졸린달 다방: 둥근 판
  ...neonSign({
    id: 'moon',
    size: [76, 76],
    seed: 9,
    board: R.signNavy,
    inside: round(38, 38, 38),
    draw: (n) =>
      n
        .curve(
          [...arc(31, 30, 20, 20, 0.12, 0.88, 28), ...arc(40, 30, 14, 14, 0.82, 0.18, 20), [45.6, 43.6]],
          'warm',
        )
        .curve(
          [
            [17, 30],
            [20, 32],
            [23, 30],
          ],
          'warm',
        )
        .text('다방', [21, 53], 14, 'pink', { gap: 6 })
        .line(
          [
            [52, 18],
            [60, 18],
            [52, 26],
            [60, 26],
          ],
          'pink',
          1,
        ),
  }),
  // 열림: 창가의 작은 판
  ...neonSign({
    id: 'open',
    size: [60, 34],
    seed: 10,
    board: R.signNavy,
    draw: (n) =>
      n.text('열림', [9, 7], 19, 'warm', { gap: 4, thin: true }).line(
        [
          [4, 4],
          [56, 4],
          [56, 30],
          [4, 30],
          [4, 4],
        ],
        'cyan',
        1,
      ),
  }),
];
