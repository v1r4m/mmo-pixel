/**
 * 콘텐츠의 형식. 화면에는 싣지 않는다: 데이터는 여기서 형만 가져가고, 값은 `validate.ts`가 시험에서 검사한다.
 * 모두 `strictObject`라서 여기 적지 않은 필드는 들어올 수 없다
 */
import { FURNITURE } from '@caravan/shared';
import { z } from 'zod';
import { ZONE_IDS } from './zones/ids.ts';

const name = z.string().trim().min(1).max(12);
const zones = z.array(z.enum(ZONE_IDS)).min(1);
/** 재료마다 나올 비중. 클수록 자주 나온다 */
const shares = z.record(z.string(), z.int().min(1).max(10)).refine((all) => Object.keys(all).length > 0);

export const material = z.strictObject({ name });
export type Material = z.infer<typeof material>;

/** 줍는 지점. 저마다 다시 생기므로 남과 다투지 않는다 */
export const gather = z.strictObject({ name, zones, finds: shares });
export type Gather = z.infer<typeof gather>;

/** 적. 전리품은 함께 싸운 사람 저마다에게 떨어진다 */
export const foe = z.strictObject({ name, zones, big: z.literal(true).optional(), drops: shares });
export type Foe = z.infer<typeof foe>;

/** 드는 재료와 수. 한 번의 산책으로 모을 만큼만 든다 */
export const craft = z
  .record(z.string(), z.int().min(1).max(6))
  .refine((needs) => Object.keys(needs).length >= 1 && Object.keys(needs).length <= 4, '재료는 1~4가지')
  .refine((needs) => Object.values(needs).reduce((a, b) => a + b, 0) <= 12, '재료는 모두 12개까지');
export type Craft = z.infer<typeof craft>;

export const content = z.strictObject({
  materials: z.record(z.string(), material),
  gathers: z.record(z.string(), gather),
  foes: z.record(z.string(), foe),
  /** 가구마다 만드는 법이 하나씩 있다 */
  crafts: z.record(z.enum(Object.keys(FURNITURE) as (keyof typeof FURNITURE)[]), craft),
});
export type Content = z.infer<typeof content>;
