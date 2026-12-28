import type { SchemaType } from '@colyseus/schema';
import { schema, t } from '@colyseus/schema';

/** 본인에게만 보내는 값의 꼬리표 */
export const OWNER = 1;

/**
 * 한 사람. 이름과 외형 말고는 `sim/body.ts`의 `Body`와 같다.
 * float32로 줄이면 구르기의 쉬는 시간처럼 경계를 따지는 값이 서버와 한 틱 어긋날 수 있어 줄이지 않는다
 */
export const Player = schema(
  {
    x: t.float64(),
    y: t.float64(),
    z: t.float64(),
    heading: t.float64(),
    gait: t.uint8(),
    within: t.float64(),
    name: t.string(),
    /** `lookCode`로 적은 외형 */
    look: t.string(),
    // 여기부터는 다음 틱을 셈하는 데만 드는 값이다. 남에게는 보내지 않는다
    way: t.int8().view(OWNER),
    fromX: t.float64().view(OWNER),
    fromZ: t.float64().view(OWNER),
    rollX: t.float64().view(OWNER),
    rollZ: t.float64().view(OWNER),
    rollLeft: t.float64().view(OWNER),
    rest: t.float64().view(OWNER),
    held: t.boolean().view(OWNER),
  },
  'Player',
);
export type Player = SchemaType<typeof Player>;

/** 열쇠는 접속 번호(sessionId). 저마다의 `StateView`에 더한 사람만 보인다 */
export const ZoneState = schema({ players: t.map(Player).view() }, 'ZoneState');
export type ZoneState = SchemaType<typeof ZoneState>;

/** 클라이언트가 틱마다 하나씩 보낸다. 값은 `sim/body.ts`의 `Command`와 같다 */
export const MoveInput = schema({ moveX: t.float32(), moveZ: t.float32(), buttons: t.uint8() }, 'MoveInput');
export type MoveInput = SchemaType<typeof MoveInput>;
