import type { Scene } from 'three/webgpu';
import type { FogSource } from '../engine/fog.ts';
import type { LampPool } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import type { Params } from '../engine/params.ts';
import type { Mirror } from '../engine/wet.ts';
import type { Air } from '../world/air.ts';

/** 제자리에서 들여다보는 실내 */
export interface Room {
  readonly focus: Point;
  readonly pitch: number;
  /** 앞벽과 지붕이 사라진 정도, 0..1. 1이면 다 열렸다 */
  open(amount: number): void;
}

export interface Stage {
  readonly scene: Scene;
  /** 처음 보는 곳 */
  readonly focus: Point;
  /** 내려보는 각, 도. 구역마다 다르다. 비우면 20 */
  readonly pitch?: number;
  readonly air?: Air;
  readonly lamps?: LampPool;
  readonly fog?: FogSource;
  readonly mirror?: Mirror;
  readonly room?: Room;
  /** t는 초. 그림은 t와 Params만으로 정해져야 한다(누적 금지) */
  update?(t: number): void;
}

export type StageFactory = (params: Params) => Promise<Stage>;
