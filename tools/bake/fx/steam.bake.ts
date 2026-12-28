/** 김. 96 × 112텍셀 48칸(12fps, 4초)이 끊김 없이 돈다. 색은 농담만 담는다: 빛과 투명함은 셰이더가 정한다 */
import { defineAsset } from '../kit/asset.ts';
import { px } from '../kit/pixelcore.ts';

const [W, H, COLUMNS, ROWS] = [96, 112, 8, 6];
const SECONDS = 4;
const FRAMES = COLUMNS * ROWS;

export default defineAsset({
  id: 'fx/steam',
  size: [W * COLUMNS, H * ROWS],
  maps: { relief: 0 },
  paint(pb) {
    const life = px.createLife({ loop: SECONDS });
    life.add(
      px.createLobes({
        moves: px.rise({
          from: [44, 110],
          len: 98,
          speed: 18,

          size: [3, 6, 9, 12],
          sway: 8,
          grow: 0.6,
        }),
        row: { edge: 'opens', inside: 'calm' },
        colors: [0xffffff, 0xa0a0a0, 0x505050],
        wind: 0,
        seed: 3,
      }),
    );
    const step = SECONDS / FRAMES;
    let cut = 0;
    const eye = { x: 0, y: 0 };
    // 한 바퀴를 먼저 돌려 첫 칸부터 차 있게 한다
    for (let i = 0; i < FRAMES; i++) life.update(step, eye);
    for (let i = 0; i < FRAMES; i++) {
      const [ox, oy] = [(i % COLUMNS) * W, Math.floor(i / COLUMNS) * H];
      const batch = {
        style: () => batch,
        resetStyle: () => batch,
        rectAt(x: number, y: number, w: number, h: number, color: number) {
          if (x < 0 || x + w > W) cut += w * h;
          for (let v = Math.max(0, y); v < Math.min(H, y + h); v++) {
            for (let u = Math.max(0, x); u < Math.min(W, x + w); u++) {
              pb.brush({ z: 0.5 }).put(ox + Math.floor(u), oy + Math.floor(v), color);
            }
          }
        },
      };
      for (const pass of [0, 1]) life.draw(batch, pass, eye);
      life.update(step, eye);
    }
    if (cut) throw new Error(`김이 칸 옆으로 ${cut}텍셀 넘쳐 잘린다`);
  },
});
