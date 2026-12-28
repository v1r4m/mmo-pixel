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
    /** 있는 차. `campers`의 열쇠 */
    home: t.string(),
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
    /** 내 차와, 나를 내보낸 차들, 일행의 차들(빈칸으로 잇는다) */
    own: t.string().view(OWNER),
    barred: t.string().view(OWNER),
    mates: t.string().view(OWNER),
    /** `partyCode`로 적은 나의 일행 */
    party: t.string().view(OWNER),
  },
  'Player',
);
export type Player = SchemaType<typeof Player>;

/** 서 있는 차 한 대. 지역 모두에게 보낸다 */
export const Camper = schema(
  {
    /** 주인의 이름 */
    owner: t.string(),
    /** 캠프 자리의 번호. `LOT`이면 외곽 주차장 */
    spot: t.int8(),
    /** `ACCESS`의 번호 */
    access: t.uint8(),
    /** `layoutCode`로 적은 가구 */
    layout: t.string(),
    /** `paintCode`로 적은 겉모습 */
    paint: t.string(),
    /** `exteriorCode`로 적은 지붕 짐, 어닝, 마당, 전구 */
    exterior: t.string(),
    /** `boxCode`로 적은 나눔 상자 속 */
    box: t.string(),
  },
  'Camper',
);
export type Camper = SchemaType<typeof Camper>;

/**
 * 사람의 열쇠는 접속 번호(sessionId)이고, 저마다의 `StateView`에 더한 사람만 보인다.
 * 차의 열쇠는 방이 붙인 번호다. DB의 번호는 내보내지 않는다
 */
export const ZoneState = schema({ players: t.map(Player).view(), campers: t.map(Camper) }, 'ZoneState');
export type ZoneState = SchemaType<typeof ZoneState>;

/** 클라이언트가 틱마다 하나씩 보낸다. 값은 `sim/body.ts`의 `Command`와 같다 */
export const MoveInput = schema({ moveX: t.float32(), moveZ: t.float32(), buttons: t.uint8() }, 'MoveInput');
export type MoveInput = SchemaType<typeof MoveInput>;
