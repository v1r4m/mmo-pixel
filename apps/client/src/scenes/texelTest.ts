import { TEXELS_PER_METER } from '@caravan/shared';
import { uv } from 'three/tsl';
import { Color, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene } from 'three/webgpu';
import { loadBaked, texels } from '../engine/textures.ts';
import type { Stage } from './stage.ts';

const GRID_TEXELS = 64;

/** 텍셀 배율 점검 장면. z = 0에 세운 2 × 2m 격자판의 왼쪽 아래가 원점이다. */
export async function createTexelTest(): Promise<Stage> {
  const scene = new Scene();
  scene.background = new Color(0x141a33);
  const size = GRID_TEXELS / TEXELS_PER_METER;

  const grid = await loadBaked('test/grid', 'a');
  const panelMaterial = new MeshBasicNodeMaterial();
  panelMaterial.colorNode = texels(grid);
  const panel = new Mesh(new PlaneGeometry(size, size), panelMaterial);
  panel.position.set(size / 2, size / 2, 0);

  const groundMaterial = new MeshBasicNodeMaterial();
  groundMaterial.colorNode = texels(grid, uv().mul(40 / size)).mul(0.2);
  const ground = new Mesh(new PlaneGeometry(40, 40), groundMaterial);
  ground.rotation.x = -Math.PI / 2;

  scene.add(ground, panel);
  return { scene, focus: { x: 1, y: 1.25, z: 0 } };
}
