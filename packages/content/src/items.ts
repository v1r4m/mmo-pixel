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
} as const satisfies Record<FurnitureKind, Item>;
export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
