import type { SchemaType } from '@colyseus/schema';
import { schema, t } from '@colyseus/schema';

/**
 * 한 사람. 이동 값은 `sim/body.ts`의 `Body`와 같다.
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
    way: t.int8(),
    fromX: t.float64(),
    fromZ: t.float64(),
    rollX: t.float64(),
    rollZ: t.float64(),
    rollLeft: t.float64(),
    rest: t.float64(),
    held: t.boolean(),
  },
  'Player',
);
export type Player = SchemaType<typeof Player>;

/** 열쇠는 접속 번호(sessionId) */
export const ZoneState = schema({ players: t.map(Player) }, 'ZoneState');
export type ZoneState = SchemaType<typeof ZoneState>;

/** 클라이언트가 틱마다 하나씩 보낸다. 값은 `sim/body.ts`의 `Command`와 같다 */
export const MoveInput = schema({ moveX: t.float32(), moveZ: t.float32(), buttons: t.uint8() }, 'MoveInput');
export type MoveInput = SchemaType<typeof MoveInput>;
