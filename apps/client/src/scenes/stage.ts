import type { ZoneId } from '@caravan/content';
import type { Look, Perch, Seat } from '@caravan/shared';
import type { Scene } from 'three/webgpu';
import type { FogSource } from '../engine/fog.ts';
import type { Framing, Zone } from '../engine/framing.ts';
import type { LampPool } from '../engine/lamps.ts';
import type { Point } from '../engine/lens.ts';
import type { Params } from '../engine/params.ts';
import type { Mirror } from '../engine/wet.ts';
import type { Hero, Place } from '../entities/hero.ts';
import type { Neighbor } from '../net/zone.ts';
import type { Air } from '../world/air.ts';
import type { Hand } from '../world/camper.ts';

/** 그림이 아는 차 한 대 */
export interface ParkedVan {
  readonly spot: number;
  readonly owner: string;
  /** `layoutCode`로 적은 가구 */
  readonly layout: string;
  /** `paintCode`로 적은 칠 */
  readonly paint: string;
  /** `exteriorCode`로 적은 바깥 꾸밈 */
  readonly exterior: string;
  /** `boxCode`로 적은 나눔 상자 속 */
  readonly box: string;
}

/** 아직 정하지 않은 배치 */
export interface Draft extends Hand {
  readonly layout: readonly Seat[];
}

/** 주인공이 걸어 다니는 장면 */
export interface Tour {
  readonly start: Hero;
  readonly place: Place;
  /** 앉고 눕고 기댈 수 있는 자리. home이 비면 길이다. 혼자 걸을 때 쓴다 */
  perches?(home: string): readonly Perch[];
  /** 함께 걷는 지역. 비우면 혼자 걷는 견본이다 */
  readonly zone?: ZoneId;
  readonly usual: Framing;
  /** 뒤의 구역이 앞의 구역을 덮는다 */
  readonly zones: readonly Zone[];
  /** 들어가 있는 집의 구도 */
  readonly indoors?: (hero: Hero) => Framing;
  /** 서 있는 차들을 그림에 옮긴다. show보다 먼저 부른다 */
  park?(campers: Iterable<readonly [key: string, camper: ParkedVan]>): void;
  /** 달리는 차 안인지. 차가 선 곳이 길 위로 옮겨 간다. park보다 먼저 부른다 */
  ride?(on: boolean): void;
  /** 달려온 거리를 알린다. 카메라가 함께 옮겨 갈 거리를 준다. ride의 뒤, park의 앞에 부른다 */
  slide?(metres: number): number;
  /** 꾸미는 동안 배치를 미리 보인다. 비우면 차의 배치로 돌아간다. show보다 먼저 부른다 */
  arrange?(preview: Draft | undefined): void;
  /** 주인공의 자세와 문이 열린 정도를 그림에 옮긴다. update보다 먼저 부른다 */
  show(hero: Hero): void;
  /** 주인공을 갈아입힌다. 다 입으면 끝난다 */
  dress?(look: Look): Promise<void>;
  /** 함께 있는 남들을 그림에 옮긴다. update보다 먼저 부른다 */
  meet?(others: Iterable<readonly [id: string, who: Neighbor]>, dt: number, t: number): void;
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
  readonly walk?: Tour;
  /** t는 초. 그림은 t와 Params만으로 정해져야 한다(누적 금지) */
  update?(t: number): void;
}

export type StageFactory = (params: Params) => Promise<Stage>;
