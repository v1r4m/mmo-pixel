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
  /** 주인공의 자리: x,z,방향,동작 */
  hero?: string;
  /** 함께 걷는 사람의 수 */
  crowd?: number;
  /** 시장에 선 차의 수 */
  camps?: number;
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
  { id: 'camper-night', scene: 'camper', focus: { x: 0, z: 0 }, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-rain', scene: 'camper', focus: { x: 0, z: 0 }, hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'camper-dusk', scene: 'camper', focus: { x: 0, z: 0 }, hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-day', scene: 'camper', focus: { x: 0, z: 0 }, hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-back', scene: 'camper', focus: { x: -9.5, z: 0 }, hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'camper-front', scene: 'camper', focus: { x: 9.5, z: 0 }, hour: 13, weather: 'clear', seed: 1, t: 2 },
  {
    id: 'home-night',
    scene: 'camper',
    focus: { x: -1, z: -1.5 },
    inside: 1,
    hour: 22,
    weather: 'clear',
    seed: 1,
    t: 2,
  },
  {
    id: 'home-rain',
    scene: 'camper',
    focus: { x: -1, z: -1.5 },
    inside: 1,
    hour: 22,
    weather: 'rain',
    seed: 1,
    t: 2,
  },
  {
    id: 'home-dusk',
    scene: 'camper',
    focus: { x: -1, z: -1.5 },
    inside: 1,
    hour: 18.5,
    weather: 'clear',
    seed: 1,
    t: 2,
  },
  {
    id: 'home-day',
    scene: 'camper',
    focus: { x: -1, z: -1.5 },
    inside: 1,
    hour: 13,
    weather: 'clear',
    seed: 1,
    t: 2,
  },
  { id: 'home-enter-1', scene: 'camper', inside: 0.22, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'home-enter-2', scene: 'camper', inside: 0.7, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'walk-run', scene: 'camper', hero: '2.6,2.4,1,run', hour: 22, weather: 'rain', seed: 1, t: 2.1 },
  { id: 'walk-edge', scene: 'camper', hero: '-11.2,-3.2,5,idle', hour: 22, weather: 'clear', seed: 1, t: 2 },
  {
    id: 'walk-behind',
    scene: 'camper',
    hero: '-6.1,2,7,walk',
    hour: 22,
    weather: 'clear',
    seed: 1,
    t: 2.1,
  },
  {
    id: 'walk-home',
    scene: 'camper',
    hero: '-2.6,-0.9,4,walk',
    inside: 1,
    hour: 22,
    weather: 'clear',
    seed: 1,
    t: 2.1,
  },
  { id: 'crowd-night', scene: 'camper', crowd: 39, hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'crowd-rain', scene: 'camper', crowd: 39, hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'market-night', scene: 'market', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'market-night-rain', scene: 'market', hour: 22, weather: 'rain', seed: 1, t: 2 },
  { id: 'market-dusk', scene: 'market', hour: 18.5, weather: 'clear', seed: 1, t: 2 },
  { id: 'market-dusk-rain', scene: 'market', hour: 18.5, weather: 'rain', seed: 1, t: 2 },
  { id: 'market-day', scene: 'market', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'market-day-rain', scene: 'market', hour: 13, weather: 'rain', seed: 1, t: 2 },
  ...(
    [
      ['camp-west', '-38.9,1.8,1,idle'],
      ['camp-east', '47.8,1.7,3,idle'],
      ['camp-row', '61.2,1.8,1,walk'],
      ['camp-gate', '20.9,1.7,1,walk'],
      ['camp-lot', '-75.6,1.7,7,idle'],
    ] as const
  ).flatMap(([id, hero]) =>
    (
      [
        ['night', 22, 'clear'],
        ['night-rain', 22, 'rain'],
        ['dusk', 18.5, 'clear'],
        ['day', 13, 'clear'],
      ] as const
    ).map(([name, hour, weather]) => ({
      id: `${id}-${name}`,
      scene: 'market',
      hero,
      camps: 12,
      hour,
      weather,
      seed: 1,
      t: 2,
    })),
  ),
  { id: 'parts-night', scene: 'parts', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'parts-day', scene: 'parts', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'materials-night', scene: 'materials', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'materials-day', scene: 'materials', hour: 13, weather: 'clear', seed: 1, t: 2 },
  { id: 'people-night', scene: 'people', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'signs-night', scene: 'signs', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'signs-night-later', scene: 'signs', hour: 22, weather: 'clear', seed: 1, t: 3.5 },
  { id: 'studio-night', scene: 'studio', hour: 22, weather: 'clear', seed: 1, t: 2 },
  { id: 'studio-day', scene: 'studio', hour: 13, weather: 'clear', seed: 1, t: 2 },
];
