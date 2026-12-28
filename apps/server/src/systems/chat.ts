import { CHAT } from '@caravan/shared';

/** 가릴 말. 낱말 사이의 띄어쓰기는 건너뛰지 않으므로 "다시 발견"은 걸리지 않는다 */
const KOREAN = [
  '씨발',
  '시발',
  '씨팔',
  'ㅅㅂ',
  '병신',
  'ㅂㅅ',
  '개새끼',
  '좆',
  '지랄',
  '느금마',
  '니애미',
  '니미럴',
  '창녀',
];
/** 낱말의 앞에서만 찾는다. 다른 낱말의 가운데에 든 것은 욕이 아니다 */
const LATIN = ['fuck', 'motherfuck', 'shit', 'bitch', 'cunt', 'nigger', 'nigga', 'faggot'];
/** 가릴 말로 시작하지만 멀쩡한 말 */
const FINE = ['시발점', '시발역', '시발택시', '병신년'];

/** 글자 사이에 끼워 눈을 속이는 것. 띄어쓰기는 넣지 않는다 */
const BETWEEN = '[^\\p{L}\\s]{0,3}';
const spread = (word: string): string => [...word].map((letter) => `${letter}+`).join(BETWEEN);
const RUDE = new RegExp(
  `(?!${FINE.join('|')})(?:${KOREAN.map(spread).join('|')})|(?<![a-z])(?:${LATIN.map(spread).join('|')})`,
  'giu',
);

/** 욕을 별표로 가린다 */
export const mask = (text: string): string => text.replace(RUDE, (found) => '*'.repeat([...found].length));

/** 보낼 수 있는 글로 다듬는다. 욕은 그대로 둔다. 빈 글이나 너무 긴 글이면 없다 */
export function clean(text: string): string | undefined {
  const tidied = text
    .normalize('NFC')
    // 줄바꿈과 탭은 띄어쓰기로, 보이지 않는 글자와 글의 방향을 뒤집는 글자는 지운다
    .replace(/\s+/gu, ' ')
    .replace(/[\p{C}\u115f\u1160\u3164\uffa0]/gu, '')
    // 한 글자에 기호를 쌓아 화면을 덮지 못하게 한다
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  return tidied && [...tidied].length <= CHAT.length ? tidied : undefined;
}

/** window ms마다 burst번까지. 어느 구간을 잘라도 넘지 않는다 */
export class Pace {
  readonly #burst: number;
  readonly #window: number;
  #times: number[] = [];

  constructor(burst: number, window: number) {
    this.#burst = burst;
    this.#window = window;
  }

  /** 지금 해도 되면 센다. 거절된 것은 세지 않는다 */
  take(now: number): boolean {
    this.#times = this.#times.filter((time) => now - time < this.#window);
    if (this.#times.length >= this.#burst) return false;
    this.#times.push(now);
    return true;
  }
}
