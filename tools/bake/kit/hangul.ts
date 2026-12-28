/** 한글을 네온관의 획(꺾은선)으로 푼다. 글꼴을 쓰지 않고 자모를 직접 정의한다. 좌표는 칸 안의 0..1 */
export type Point = readonly [x: number, y: number];
export type Stroke = readonly Point[];

export function arc(cx: number, cy: number, rx: number, ry: number, from = 0, to = 1, steps = 20): Stroke {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const;
  });
}

const CONSONANT: Readonly<Record<string, readonly Stroke[]>> = {
  ㄱ: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  ],
  ㄴ: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
    ],
  ],
  ㄷ: [
    [
      [1, 0],
      [0, 0],
      [0, 1],
      [1, 1],
    ],
  ],
  ㄹ: [
    [
      [0, 0],
      [1, 0],
      [1, 0.5],
      [0, 0.5],
      [0, 1],
      [1, 1],
    ],
  ],
  ㅁ: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
  ㅂ: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ],
    [
      [0, 0.5],
      [1, 0.5],
    ],
  ],
  ㅅ: [
    [
      [0.5, 0],
      [0.5, 0.35],
      [0, 1],
    ],
    [
      [0.5, 0.35],
      [1, 1],
    ],
  ],
  ㅇ: [arc(0.5, 0.5, 0.5, 0.5)],
  ㅈ: [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0.5, 0],
      [0.5, 0.4],
      [0, 1],
    ],
    [
      [0.5, 0.4],
      [1, 1],
    ],
  ],
  ㅊ: [
    [
      [0.3, 0],
      [0.7, 0],
    ],
    [
      [0, 0.32],
      [1, 0.32],
    ],
    [
      [0.5, 0.32],
      [0.5, 0.55],
      [0, 1],
    ],
    [
      [0.5, 0.55],
      [1, 1],
    ],
  ],
  ㅋ: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0.5],
      [1, 0.5],
    ],
  ],
  ㅌ: [
    [
      [1, 0],
      [0, 0],
      [0, 1],
      [1, 1],
    ],
    [
      [0, 0.5],
      [1, 0.5],
    ],
  ],
  ㅍ: [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0, 1],
      [1, 1],
    ],
    [
      [0.3, 0],
      [0.3, 1],
    ],
    [
      [0.7, 0],
      [0.7, 1],
    ],
  ],
  ㅎ: [
    [
      [0.3, 0],
      [0.7, 0],
    ],
    [
      [0, 0.28],
      [1, 0.28],
    ],
    arc(0.5, 0.77, 0.34, 0.23),
  ],
};
const half = (strokes: readonly Stroke[], at: number): Stroke[] =>
  strokes.map((s) => s.map(([x, y]) => [at + x * 0.42, y] as const));
const consonant = (jamo: string): readonly Stroke[] => {
  const twin = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' }[jamo];
  const strokes = CONSONANT[twin ?? jamo];
  if (!strokes) throw new Error(`획이 없는 자모: ${jamo}`);
  return twin ? [...half(strokes, 0), ...half(strokes, 0.58)] : strokes;
};

/** 세로 모음은 오른쪽 칸, 가로 모음은 아래 칸을 쓴다 */
const UPRIGHT: Readonly<Record<string, readonly Stroke[]>> = {
  ㅏ: [
    [
      [0.2, 0],
      [0.2, 1],
    ],
    [
      [0.2, 0.5],
      [1, 0.5],
    ],
  ],
  ㅐ: [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0.5],
      [1, 0.5],
    ],
  ],
  ㅑ: [
    [
      [0.2, 0],
      [0.2, 1],
    ],
    [
      [0.2, 0.33],
      [1, 0.33],
    ],
    [
      [0.2, 0.67],
      [1, 0.67],
    ],
  ],
  ㅓ: [
    [
      [0.9, 0],
      [0.9, 1],
    ],
    [
      [0, 0.5],
      [0.9, 0.5],
    ],
  ],
  ㅔ: [
    [
      [0.45, 0],
      [0.45, 1],
    ],
    [
      [1, 0],
      [1, 1],
    ],
    [
      [-0.1, 0.5],
      [0.45, 0.5],
    ],
  ],
  ㅕ: [
    [
      [0.9, 0],
      [0.9, 1],
    ],
    [
      [0, 0.33],
      [0.9, 0.33],
    ],
    [
      [0, 0.67],
      [0.9, 0.67],
    ],
  ],
  ㅣ: [
    [
      [0.6, 0],
      [0.6, 1],
    ],
  ],
  ㅒ: [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0.33],
      [1, 0.33],
    ],
    [
      [0, 0.67],
      [1, 0.67],
    ],
  ],
  ㅖ: [
    [
      [0.45, 0],
      [0.45, 1],
    ],
    [
      [1, 0],
      [1, 1],
    ],
    [
      [-0.1, 0.33],
      [0.45, 0.33],
    ],
    [
      [-0.1, 0.67],
      [0.45, 0.67],
    ],
  ],
};
const FLAT: Readonly<Record<string, readonly Stroke[]>> = {
  ㅗ: [
    [
      [0, 1],
      [1, 1],
    ],
    [
      [0.5, 0],
      [0.5, 1],
    ],
  ],
  ㅛ: [
    [
      [0, 1],
      [1, 1],
    ],
    [
      [0.3, 0],
      [0.3, 1],
    ],
    [
      [0.7, 0],
      [0.7, 1],
    ],
  ],
  ㅜ: [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0.5, 0],
      [0.5, 1],
    ],
  ],
  ㅠ: [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0.3, 0],
      [0.3, 1],
    ],
    [
      [0.7, 0],
      [0.7, 1],
    ],
  ],
  ㅡ: [
    [
      [0, 0],
      [1, 0],
    ],
  ],
};
/** 가로와 세로가 함께 있는 모음 */
const BOTH: Readonly<Record<string, readonly [flat: string, upright: string]>> = {
  ㅘ: ['ㅗ', 'ㅏ'],
  ㅙ: ['ㅗ', 'ㅐ'],
  ㅚ: ['ㅗ', 'ㅣ'],
  ㅝ: ['ㅜ', 'ㅓ'],
  ㅞ: ['ㅜ', 'ㅔ'],
  ㅟ: ['ㅜ', 'ㅣ'],
  ㅢ: ['ㅡ', 'ㅣ'],
};

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';

/** 글자 하나를 0..1 칸 안의 획으로 */
export function syllable(char: string): Stroke[] {
  const code = char.charCodeAt(0) - 0xac00;
  if (char.length !== 1 || code < 0 || code > 11171) throw new Error(`한글 글자가 아니다: ${char}`);
  const first = INITIALS[Math.floor(code / 588)] ?? '';
  const vowel = VOWELS[Math.floor((code % 588) / 28)] ?? '';
  const last = (FINALS[code % 28] ?? ' ').trim();

  const strokes: Stroke[] = [];
  const place = (from: readonly Stroke[] | undefined, x: number, y: number, w: number, h: number): void => {
    if (!from) throw new Error(`획이 없는 모음: ${vowel}`);
    for (const s of from) strokes.push(s.map(([px, py]) => [x + px * w, y + py * h] as const));
  };
  // 가로획이 셋인 받침은 획 사이가 비도록 칸을 키운다
  const tall = 'ㄹㅌ'.includes(last) && last !== '';
  const top = !last ? 1 : tall ? 0.46 : 0.56;
  const both = BOTH[vowel];
  if (both) {
    place(consonant(first), 0.04, 0, 0.5, top * 0.5);
    place(FLAT[both[0]], 0, top * 0.68, 0.62, top * 0.3);
    place(UPRIGHT[both[1]], 0.74, 0, 0.26, top);
  } else if (FLAT[vowel]) {
    // 받침이 있으면 세 층이 되므로 첫소리를 낮춰 사이를 비운다
    place(consonant(first), 0.15, 0, 0.7, top * (last ? 0.46 : 0.52));
    place(FLAT[vowel], 0, top * (last ? 0.8 : 0.72), 1, top * (last ? 0.2 : 0.28));
  } else {
    place(consonant(first), 0, top * 0.06, 'ㄲㄸㅃㅆㅉ'.includes(first) ? 0.6 : 0.52, top * 0.86);
    place(UPRIGHT[vowel], 0.68, 0, 0.32, top);
  }
  if (last) place(consonant(last), 0.14, tall ? 0.6 : 0.7, 0.72, tall ? 0.4 : 0.3);
  return strokes;
}
