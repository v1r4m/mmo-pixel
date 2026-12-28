import { TEXELS_PER_METER } from '@caravan/shared';
import { floor, sin, uv, vec2 } from 'three/tsl';
import { Mesh, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { clock } from '../engine/clock.ts';

/** 늘어진 정도, m. 바람에 늘어짐이 이만큼(비율) 변한다 */
const SWAY = 0.09;

/**
 * 두 끝이 묶인 전선. 원점은 두 끝의 가운데이고 줄은 그 아래로 늘어진다.
 * 굵기 1~2텍셀의 도트 줄로 그린다. 그림자는 부서지므로 드리우지 않는다.
 */
export function createWire(length: number, sag: number, seed = 0): Mesh {
  const columns = Math.round(length * TEXELS_PER_METER);
  const rows = Math.ceil(sag * (1 + SWAY * 2) * TEXELS_PER_METER) + 4;
  const material = new MeshStandardNodeMaterial({ color: 0x1c2030, roughness: 0.8 });
  const cell = floor(uv().mul(vec2(columns, rows)));
  // 양 끝이 0, 가운데가 1
  const s = cell.x.add(0.5).div(columns).mul(2).sub(1);
  const belly = s.mul(s).oneMinus();
  const wind = sin(clock.mul(1.7).add(seed * 2.1))
    .mul(0.7)
    .add(sin(clock.mul(0.6).add(seed)).mul(0.3))
    .add(sin(clock.mul(2.6).sub(s.mul(5))).mul(0.25));
  const drop = belly.mul(wind.mul(SWAY).add(1)).mul(sag * TEXELS_PER_METER);
  const line = floor(drop).add(1);
  const from = cell.y.oneMinus().add(rows - 2);
  material.maskNode = from.greaterThanEqual(line).and(from.lessThan(line.add(2)));
  const mesh = new Mesh(new PlaneGeometry(length, rows / TEXELS_PER_METER), material);
  mesh.geometry.translate(0, -rows / 2 / TEXELS_PER_METER, 0);
  return mesh;
}
