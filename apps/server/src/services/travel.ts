import type { ZoneId } from '@caravan/content';
import type { Body, SeatTicket } from '@caravan/shared';
import { ROAD_ROOM } from '@caravan/shared';
import { matchMaker } from '@colyseus/core';
import type { Passport } from './characters.ts';

/** 차를 타고 방을 옮기는 사람이 들고 가는 것. x는 차의 원점에서 잰다 */
export interface Aboard {
  /** 탄 차의 주인 */
  readonly owner: string;
  readonly body: Body;
}

/** 옮겨 가는 차 한 대. 차가 이미 가 있으면 van이 없다 */
export interface Ride {
  readonly van?: Pick<Passport, 'character' | 'camper'>;
  readonly riders: readonly Passport[];
}

/** 자리를 잡은 방과, 탄 차례대로의 자리 */
export interface Landing {
  readonly room: string;
  readonly seats: readonly SeatTicket[];
}

type Listing = Awaited<ReturnType<typeof matchMaker.createRoom>>;

/** 모두의 자리를 한 방에 잡는다. 한 사람이라도 못 앉으면 없다 */
async function receive(room: Listing, ride: Ride): Promise<Landing | undefined> {
  const kept: string[] | undefined = await matchMaker
    .remoteRoomCall(room.roomId, 'receive', [ride])
    .catch(() => undefined);
  if (!kept) return undefined;
  return { room: room.roomId, seats: kept.map((id) => matchMaker.buildSeatReservation(room, id)) };
}

/** 달리는 방을 열고 모두 태운다 */
export async function openRoad(to: ZoneId, ride: Ride): Promise<Landing | undefined> {
  return receive(await matchMaker.createRoom(ROAD_ROOM, { to }), ride);
}

/** 도착할 채널을 고른다: 가려던 방, 붐비는 방, 새 방의 차례 */
export async function land(to: ZoneId, ride: Ride, first?: string): Promise<Landing | undefined> {
  const rooms = await matchMaker.query({ name: to });
  const rank = ({ roomId, clients }: Listing): number => (roomId === first ? Infinity : clients);
  for (const room of rooms.sort((a, b) => rank(b) - rank(a))) {
    const landing = await receive(room, ride);
    if (landing) return landing;
  }
  return receive(await matchMaker.createRoom(to, {}), ride);
}
