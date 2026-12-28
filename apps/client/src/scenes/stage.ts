import type { Scene } from 'three/webgpu';
import type { Point } from '../engine/lens.ts';
import type { Params } from '../engine/params.ts';

export interface Stage {
  readonly scene: Scene;
  /** 처음 보는 곳 */
  readonly focus: Point;
  /** t는 초. 그림은 t와 Params만으로 정해져야 한다(누적 금지) */
  update?(t: number): void;
}

export type StageFactory = (params: Params) => Promise<Stage>;
