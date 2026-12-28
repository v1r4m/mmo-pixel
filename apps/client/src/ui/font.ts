/** 화면의 글자. 픽셀 글꼴을 화면 픽셀의 정수배로만 쓴다. (docs/design/02-art-bible.md §8) */
import url from 'galmuri/dist/Galmuri11.woff2?url';

/** 글꼴의 설계 크기와 줄 높이, 글자 픽셀 */
export const EM = 12;
export const LINE = 14;
export const FAMILY = 'Galmuri11, sans-serif';

/** 색. 창은 반투명 남색 판, 강조는 따뜻한 색 하나 */
export const INK = { text: '#e4e8f4', edge: '#12152a', plate: '#12152ae0', line: '#4a5078', warm: '#ffd89a' };

/** 글자 픽셀 하나가 차지하는 화면 픽셀 */
export const letterScale = (height: number): number => Math.max(1, Math.round(height / 540));

let loading: Promise<unknown> | undefined;
/** 여러 번 불러도 한 번만 읽는다. 읽지 못하면 기본 글꼴로 보인다 */
export function loadFont(): Promise<unknown> {
  loading ??= (async () => {
    const face = new FontFace('Galmuri11', `url(${url})`);
    document.fonts.add(face);
    await face.load();
  })().catch((cause: unknown) => console.error('글꼴을 읽지 못했다:', cause));
  return loading;
}

/** 어느 바탕에서도 읽히게 글자에 1픽셀 테두리를 두른다. px는 글자 픽셀의 CSS 크기 */
export const outlined = (px: number): string =>
  [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => `${x * px}px ${y * px}px ${INK.edge}`)).join(',');
