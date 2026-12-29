import type { Material } from './schema.ts';

/** 재료 18종. 열쇠는 저장소에 적히므로 바꾸지 않는다 */
export const MATERIALS = {
  // 가구를 만드는 것
  scrap: { name: '고철' },
  plank: { name: '판자' },
  cloth: { name: '천 조각' },
  wire: { name: '전선' },
  glass: { name: '유리 조각' },
  screws: { name: '나사못' },
  tube: { name: '네온관' },
  circuit: { name: '전자 부품' },
  rubber: { name: '고무' },
  stuffing: { name: '솜' },
  paper: { name: '종이' },
  dye: { name: '염료' },
  clay: { name: '점토' },
  // 심고 요리하는 것
  salt: { name: '소금' },
  mushroom: { name: '버섯' },
  cactusFruit: { name: '선인장 열매' },
  herb: { name: '들풀' },
  seeds: { name: '씨앗' },
} as const satisfies Record<string, Material>;
export type MaterialId = keyof typeof MATERIALS;
export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];

export type Shares = Partial<Record<MaterialId, number>>;
