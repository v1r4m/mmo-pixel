import type { FurnitureKind } from '@caravan/shared';

export interface Item {
  readonly name: string;
  readonly sort: 'furniture';
}

/** 아이템. 열쇠는 저장소에 적히므로 바꾸지 않는다. 재료는 줍기를 만들 때 더한다(ROADMAP M4-2) */
export const ITEMS = {
  bed: { name: '침대', sort: 'furniture' },
  shelf: { name: '책장', sort: 'furniture' },
  stove: { name: '조리대', sort: 'furniture' },
  fridge: { name: '냉장고', sort: 'furniture' },
  lamp: { name: '스탠드', sort: 'furniture' },
  sofa: { name: '소파', sort: 'furniture' },
  table: { name: '낮은 탁자', sort: 'furniture' },
  chest: { name: '궤짝', sort: 'furniture' },
  globe: { name: '지구본', sort: 'furniture' },
  radio: { name: '라디오', sort: 'furniture' },
  tea: { name: '머그잔과 그릇', sort: 'furniture' },
  cards: { name: '벽에 붙인 엽서', sort: 'furniture' },
  desk: { name: '책상', sort: 'furniture' },
  armchair: { name: '안락의자', sort: 'furniture' },
  cabinet: { name: '서랍장', sort: 'furniture' },
  stool: { name: '걸상', sort: 'furniture' },
  plant: { name: '큰 화분', sort: 'furniture' },
  heater: { name: '난로', sort: 'furniture' },
  arcade: { name: '오락기', sort: 'furniture' },
  washer: { name: '세탁기', sort: 'furniture' },
  tv: { name: '작은 텔레비전', sort: 'furniture' },
  cactus: { name: '선인장', sort: 'furniture' },
  books: { name: '책 더미', sort: 'furniture' },
  poster: { name: '여행 포스터', sort: 'furniture' },
  clock: { name: '벽시계', sort: 'furniture' },
  guitar: { name: '벽에 건 기타', sort: 'furniture' },
  screen: { name: '병풍', sort: 'furniture' },
  bench: { name: '긴 걸상', sort: 'furniture' },
  suitcases: { name: '여행 가방 더미', sort: 'furniture' },
  lantern: { name: '랜턴', sort: 'furniture' },
  aquarium: { name: '어항', sort: 'furniture' },
  record: { name: '전축', sort: 'furniture' },
  neon: { name: '네온 간판', sort: 'furniture' },
  pennant: { name: '깃발 줄', sort: 'furniture' },
  sofaPlum: { name: '자주색 소파', sort: 'furniture' },
  bedFaded: { name: '빛바랜 침대', sort: 'furniture' },
  fridgeGreen: { name: '초록 냉장고', sort: 'furniture' },
  armchairCream: { name: '크림색 안락의자', sort: 'furniture' },
  lampBlue: { name: '푸른 스탠드', sort: 'furniture' },
  cabinetMint: { name: '하얀 서랍장', sort: 'furniture' },
} as const satisfies Record<FurnitureKind, Item>;
export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
