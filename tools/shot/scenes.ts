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
  /** 차마다 안에 있는 사람의 수 */
  lodgers?: number;
  /** 시장에 선 차의 수 */
  camps?: number;
  /** 내 차에 놓인 가구. `layoutCode`로 적는다 */
  layout?: string;
  /** 내 차의 칠. `paintCode`로 적는다 */
  paint?: string;
  /** 내 차의 바깥 꾸밈. `exteriorCode`로 적는다 */
  exterior?: string;
  /** 앞벽이 사라진 정도, 0..1 */
  inside?: number;
  /** 달리는 차 안 */
  riding?: boolean;
  /** 멈출 순간, 초 */
  t: number;
}

/** 저마다의 배치. turned는 가구를 옆으로, back은 뒤로 돌려 방을 나눈다 */
const LAYOUTS = {
  turned:
    '1.bed.0.0.1 2.shelf.8.0.1 3.stove.13.0.0 4.fridge.20.0.0 5.sofa.24.2.1 6.table.20.4.1 7.chest.9.8.2 8.lamp.7.0.0 9.globe.8.1.1 10.radio.20.1.0 11.tea.20.4.1 12.cards.18.8.0',
  back: '1.bed.0.0.0 2.stove.11.0.0 3.fridge.18.0.0 4.shelf.9.4.2 5.sofa.21.6.2 6.table.22.1.0 7.chest.13.9.2 8.lamp.27.5.0 9.globe.9.5.0 10.radio.19.2.0 11.tea.23.2.0 12.cards.18.8.0',
  // 처음 받는 차에는 없는 가구로 꾸민 방
  more: '1.bed.0.0.0 2.desk.12.0.0 3.stool.14.3.0 4.cabinet.18.0.0 5.plant.9.0.0 6.arcade.25.0.0 7.armchair.21.4.1 8.heater.22.0.0 9.washer.9.6.0 10.tv.18.0.0 11.cactus.12.0.0 12.books.15.0.0 13.lamp.24.0.0 14.clock.18.8.0 15.poster.9.6.0',
  moreTurned:
    '1.arcade.0.0.1 2.heater.4.0.0 3.cabinet.6.0.1 4.armchair.9.0.0 5.washer.14.0.0 6.desk.18.0.1 7.stool.21.2.0 8.plant.25.0.0 9.sofa.9.7.2 10.lamp.27.3.0 11.tv.6.1.1 12.books.18.4.1 13.cactus.15.1.0 14.guitar.9.5.0 15.clock.18.8.0 16.table.22.7.0 17.tea.22.7.0',
  moreBack:
    '1.desk.2.4.2 2.stool.4.2.0 3.arcade.10.4.2 4.armchair.14.4.2 5.cabinet.19.4.2 6.washer.24.4.2 7.heater.24.0.2 8.plant.0.0.0 9.sofa.15.0.0 10.lamp.20.0.0 11.tv.19.4.2 12.books.5.5.2 13.cactus.25.5.0 14.guitar.9.5.0 15.clock.18.8.0 16.poster.9.0.0',
  // 빛나는 가구와 색만 다른 가구
  glow: '1.bedFaded.0.0.0 2.cabinetMint.9.0.0 3.fridgeGreen.13.0.0 4.suitcases.16.0.0 5.sofaPlum.20.0.0 6.lampBlue.25.0.0 7.heater.17.3.0 8.armchairCream.21.6.0 9.bench.10.6.0 10.aquarium.9.0.0 11.cactus.12.1.0 12.record.16.0.0 13.radio.13.0.0 14.neon.18.8.0 15.poster.9.6.0',
  // 스탠드 없이 작은 빛들로만 밝힌 방
  dim: '1.screen.1.3.0 2.bench.0.0.0 3.plant.7.0.0 4.heater.9.0.0 5.cabinetMint.12.0.2 6.desk.17.0.0 7.arcade.25.0.0 8.suitcases.13.6.2 9.armchairCream.21.6.1 10.lantern.18.0.0 11.aquarium.12.0.0 12.record.20.0.0 13.neon.18.8.0 14.guitar.9.5.0 15.stool.23.0.0 16.cactus.14.6.0 17.pennant.3.9.0',
} as const;

/** 새 가구를 가리지 않게 사람이 서는 곳: x, z, 보는 쪽 */
const WHERE = {
  more: '-3.2,-1.31,1',
  moreTurned: '-0.35,-1.0,1',
  moreBack: '2.06,-0.62,3',
  glow: '-3.2,-1.31,1',
  dim: '0.1,-0.95,2',
} as const;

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
  ...(['turned', 'back'] as const).flatMap((name) =>
    (
      [
        ['night', 22],
        ['day', 13],
      ] as const
    ).map(([when, hour]) => ({
      id: `home-${name}-${when}`,
      scene: 'camper',
      layout: LAYOUTS[name],
      focus: { x: -1, z: -1.5 },
      inside: 1,
      hour,
      weather: 'clear' as const,
      seed: 1,
      t: 2,
    })),
  ),
  ...(['more', 'moreTurned', 'moreBack', 'glow', 'dim'] as const).map((name) => ({
    id: `home-${name.replace(/more(?=.)/, 'more-').toLowerCase()}`,
    scene: 'camper',
    layout: LAYOUTS[name],
    hero: `${WHERE[name]},idle`,
    focus: { x: -1, z: -1.5 },
    inside: 1,
    hour: 22,
    weather: 'clear' as const,
    seed: 1,
    t: 2,
  })),
  // 칠과 데칼
  ...(
    [
      ['plum', '6.7.10.5.4', '1.9,1.9,3', 22],
      ['green', '4.1.9.10.7', '-2.6,1.8,1', 22],
      ['charcoal', '8.3.7.3.8', '1.9,1.9,3', 22],
      ['navy', '5.7.9.7.9', '1.9,1.9,3', 13],
      ['red', '3.1.5.2.6', '1.9,1.9,3', 18.5],
    ] as const
  ).map(([name, paint, hero, hour]) => ({
    id: `van-${name}`,
    scene: 'camper',
    paint,
    hero: `${hero},idle`,
    focus: { x: 0, z: 0 },
    hour,
    weather: 'clear' as const,
    seed: 1,
    t: 2,
  })),
  // 지붕 짐, 어닝, 마당, 전구: 지붕 다섯, 어닝, 마당 둘, 전구
  ...(
    [
      ['chairs', '8.9.1.10.11.1.3.1.1', '0.1.2.1.0', '1.9,1.9,3', 22],
      ['deck', '4.3.5.6.7.4.2.4.2', '5.7.9.7.9', '1.9,1.9,3', 18.5],
      ['table', '10.2.8.4.9.5.4.5.3', '4.1.9.10.7', '1.9,1.9,3', 22],
      ['open', '11.0.9.0.8.0.5.3.4', '6.7.10.5.4', '1.9,1.9,3', 22],
      ['day', '1.8.9.10.11.2.1.5.1', '3.1.5.2.6', '1.9,1.9,3', 13],
      // 사람이 비켜서 나눔 상자가 다 보인다
      ['box', '8.9.1.10.11.1.3.1.1', '0.1.2.1.0', '3.6,1.9,3', 22],
    ] as const
  ).map(([name, exterior, paint, hero, hour]) => ({
    id: `yard-${name}`,
    scene: 'camper',
    ...{ paint, exterior },
    hero: `${hero},idle`,
    focus: { x: 0, z: 0 },
    hour,
    weather: 'clear' as const,
    seed: 1,
    t: 2,
  })),
  // 앉고 눕고 기댄 사람. 자리는 적은 곳에서 가장 가까운 것이다
  ...(
    [
      ['sofa', 1, '1.6,-2.4,2,sit', undefined],
      ['bed', 1, '-2.9,-2.6,2,lie', undefined],
      ['lean', 1, '-0.6,-1.9,2,lean', undefined],
      ['turned', 1, '1.8,-1.8,2,sit', LAYOUTS.turned],
      ['back', 1, '1.8,-1,2,sit', LAYOUTS.back],
      ['yard', 0, '-1.9,0.9,2,sit', undefined],
      ['deck', 0, '-3.9,0.9,2,recline', undefined],
      ['side', 0, '-0.6,0.2,2,lean', undefined],
    ] as const
  ).map(([name, inside, hero, layout]) => ({
    id: `rest-${name}`,
    scene: 'camper',
    ...(inside ? {} : { exterior: '8.9.1.10.11.1.4.1.1', focus: { x: 0, z: 0 } }),
    ...(layout && { layout }),
    hero,
    inside,
    hour: 22,
    weather: 'clear' as const,
    seed: 1,
    t: 2,
  })),
  // 책장 뒤에 선 사람
  {
    id: 'home-behind',
    scene: 'camper',
    layout: LAYOUTS.back,
    hero: '-2.35,-2.5,2,idle',
    inside: 1,
    hour: 22,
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
  ...(
    [
      ['close', '-38.9,1.8,1,idle', 22],
      ['row', '61.2,1.8,1,walk', 22],
      ['day', '-38.9,1.8,1,idle', 13],
    ] as const
  ).map(([id, hero, hour]) => ({
    ...{ id: `window-${id}`, scene: 'market', hero, camps: 12, lodgers: 2, hour },
    ...{ weather: 'clear' as const, seed: 1, t: 2 },
  })),
  {
    id: 'wheel-night',
    scene: 'market',
    hero: '-1.28,-0.6,0,sit',
    inside: 1,
    hour: 22,
    weather: 'clear',
    seed: 1,
    t: 2,
  },
  // 달리는 차. 떠난 지 t초가 지난 자리의 풍경이다
  ...(
    [
      ['road-night', 22, 'clear', 9],
      ['road-night-2', 22, 'clear', 21],
      ['road-night-3', 22, 'clear', 36],
      ['road-night-4', 22, 'clear', 58],
      ['road-night-rain', 22, 'rain', 29],
      ['road-dusk', 18.5, 'clear', 45],
      ['road-day', 13, 'clear', 14],
    ] as const
  ).map(([id, hour, weather, t], i) => ({
    ...{ id, scene: 'market', riding: true, hour, weather, seed: 1, t },
    // 하나는 운전석에 앉아 있다
    ...(i === 0 && { hero: '403.22,-0.6,0,sit' }),
  })),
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
