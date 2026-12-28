/** 기준 장면. 카메라, 시각, 날씨, 시드, 순간을 고정한다. (docs/design/02-art-bible.md §9) */
export interface ShotScene {
  /** 파일 이름이 된다 */
  id: string;
  /** 클라이언트의 장면 이름 */
  scene: string;
  focus?: { x?: number; y?: number; z?: number };
  hour: number;
  weather: 'clear' | 'rain' | 'fog' | 'dust';
  seed: number;
  /** 앞벽이 사라진 정도, 0..1 */
  inside?: number;
  /** 멈출 순간, 초 */
  t: number;
}

export const SHOTS: readonly ShotScene[] = [
  { id: 'lights-night', scene: 'lights', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'lights-dusk', scene: 'lights', hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'lights-day', scene: 'lights', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'lights-fog', scene: 'lights', hour: 22, weather: 'fog', seed: 1, t: 2 },
  { id: 'water-night', scene: 'water', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'water-rain', scene: 'water', hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'water-dusk', scene: 'water', hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'overlook-rain', scene: 'overlook', hour: 22, weather: 'rain', seed: 1, t: 6.2 },
  { id: 'overlook-rain-later', scene: 'overlook', hour: 22, weather: 'rain', seed: 1, t: 7.4 },
  { id: 'overlook-night', scene: 'overlook', hour: 22, weather: 'clear', seed: 1, t: 6.2 },
  { id: 'overlook-dusk', scene: 'overlook', hour: 18.5, weather: 'clear', seed: 1, t: 6.2 },
  { id: 'overlook-day', scene: 'overlook', hour: 13, weather: 'clear', seed: 1, t: 6.2 },
  { id: 'camper-night', scene: 'camper', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-rain', scene: 'camper', hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'camper-dusk', scene: 'camper', hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-day', scene: 'camper', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-back', scene: 'camper', focus: { x: -9.5 }, hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-front', scene: 'camper', focus: { x: 9.5 }, hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-night', scene: 'camper', inside: 1, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-rain', scene: 'camper', inside: 1, hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'home-dusk', scene: 'camper', inside: 1, hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-day', scene: 'camper', inside: 1, hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-enter-1', scene: 'camper', inside: 0.22, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-enter-2', scene: 'camper', inside: 0.7, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'materials-night', scene: 'materials', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'materials-day', scene: 'materials', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'people-night', scene: 'people', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'signs-night', scene: 'signs', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'signs-night-later', scene: 'signs', hour: 22, weather: 'clear', seed: 1, t: 3.5 },
  { id: 'studio-night', scene: 'studio', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'studio-day', scene: 'studio', hour: 13, weather: 'clear', seed: 1, t: 2 },
];
