import { defineAsset } from '../kit/asset.ts';
import { px } from '../kit/pixelcore.ts';

/** 도구 점검용. 게임에는 쓰지 않는다. */
export default [
  // 1텍셀 바둑판, 8텍셀(0.25m)마다 색이 바뀌고 32텍셀(1m)마다 선. M0-4의 텍셀 배율 확인에 쓴다
  defineAsset({
    id: 'test/grid',
    size: [64, 64],
    maps: { wrap: true },
    paint(pb) {
      pb.brush({ z: 0.5 });
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const light = (x + y) % 2 === 0;
          const warm = ((x >> 3) + (y >> 3)) % 2 === 0;
          const line = x % 32 === 0 || y % 32 === 0;
          pb.put(x, y, line ? 0xff2d86 : light ? (warm ? 0xffd89a : 0xc8ccd8) : 0x20242e);
        }
      }
    },
  }),
  // 이음매가 있는 철판과 켜진 창. 노멀과 발광 확인용
  defineAsset({
    id: 'test/panels',
    size: [96, 64],
    paint(pb) {
      const ramp = px.rampFrom([0x14161e, 0x4a5060, 0x9aa0ac], 7);
      const pattern = px.patternOf('panels', { cell: [24, 16], seed: 3 });
      px.paintSurface(pb, px.shapeRect(4, 4, 88, 56), px.formFlat(), { ramp, pattern }, { z: 0.5 });
      pb.brush({ z: 0.4, emis: 0, nx: 0, ny: 0 }).rect(34, 18, 28, 24, 0x14161e);
      pb.brush({ z: 0.38, emis: 200 }).rect(36, 20, 24, 20, 0xffb35c);
    },
  }),
];
