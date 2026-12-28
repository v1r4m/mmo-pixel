import { TEXELS_PER_METER } from '@caravan/shared';
import { Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { TexelCamera } from '../src/engine/camera.ts';
import { computeLens, onScreen, onTexels, texelScale } from '../src/engine/lens.ts';

const SIZES = [
  [1280, 720, 2],
  [1920, 1080, 3],
  [2560, 1440, 4],
  [1366, 768, 2],
  [1727, 963, 3], // 홀수 창
  [640, 200, 1],
] as const;

function project(view: TexelCamera, w: number, h: number, x: number, y: number, z: number): [number, number] {
  view.camera.updateMatrixWorld();
  const p = new Vector3(x, y, z).project(view.camera);
  return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
}

test.each(SIZES)('%ix%i: 초점 평면의 1텍셀은 %i픽셀이고 픽셀 경계에 놓인다', (w, h, k) => {
  expect(texelScale(h)).toBe(k);
  const view = new TexelCamera();
  for (const x of [0, 0.377, -12.3456, 61.7]) {
    const focus = { x, y: 1.25, z: x * 0.7 };
    for (const zoom of [0, 1]) {
      view.aim(focus, w, h, zoom);
      // 초점에서 먼 텍셀까지 본다
      const tx = Math.round(x * TEXELS_PER_METER) + 100;
      const at = (i: number, j: number) =>
        project(view, w, h, (tx + i) / TEXELS_PER_METER, j / TEXELS_PER_METER, focus.z);
      const [x0, y0] = at(0, 0);
      const [x1, y1] = at(1, 1);
      expect(x1 - x0).toBeCloseTo(k + zoom, 4);
      expect(y0 - y1).toBeCloseTo(k + zoom, 4);
      expect(x0).toBeCloseTo(Math.round(x0), 3);
      expect(y0).toBeCloseTo(Math.round(y0), 3);
    }
  }
});

test('초점은 화면 가운데, 앞쪽 바닥은 그 아래에 보인다', () => {
  const view = new TexelCamera();
  view.aim({ x: 0, y: 0, z: 0 }, 1920, 1080);
  expect(project(view, 1920, 1080, 0, 0, 0)[1]).toBeCloseTo(540, 3);
  expect(project(view, 1920, 1080, 0, 0, 2)[1]).toBeGreaterThan(560);
});

test('화면 자리를 셈한 값이 카메라가 그리는 자리와 같다', () => {
  const view = new TexelCamera();
  for (const [w, h] of SIZES)
    for (const [zoom, pitch] of [
      [0, 20],
      [0.4, 10],
      [1, 15],
    ] as const) {
      const focus = { x: 3.21, y: 2.4, z: -1.7 };
      view.aim(focus, w, h, zoom, pitch);
      for (const at of [focus, { x: 6, y: 0, z: 2 }, { x: -4, y: 5, z: -12 }]) {
        const [x, y] = onScreen(computeLens(w, h, focus, zoom, pitch), at);
        const drawn = project(view, w, h, at.x, at.y, at.z);
        expect(x).toBeCloseTo(drawn[0], 2);
        expect(y).toBeCloseTo(drawn[1], 2);
      }
    }
});

test('낮은 단계의 초점은 텍셀 가운데에 놓인다', () => {
  const { x, y, z } = onTexels({ x: 0.63, y: 3.01, z: 2.1 });
  expect((x * 32) % 1).toBeCloseTo(0.5);
  expect((y * 32) % 1).toBeCloseTo(0);
  expect(Math.abs(x - 0.63)).toBeLessThan(1 / 32);
  expect(z).toBe(2.1);
});
