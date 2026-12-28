/**
 * 클라이언트의 접속 시험이 띄우는 서버. 새 데이터베이스로 켜고, 표준 입력이 닫히면 지우고 끝낸다.
 * 방에는 사람을 미는 메시지와 쌓인 신고를 보는 메시지가 더 있다
 */

import type { ItemId } from '@caravan/content';
import { CAMP_LAND, LANDS } from '@caravan/content';
import {
  BOARDING,
  bodyOf,
  CHANNEL_SIZE,
  copyBody,
  FIRST_HOME,
  floorplan,
  LOT,
  SPARE_SEATS,
  standing,
} from '@caravan/shared';
import { matchMaker } from '@colyseus/core';
import { campers, characters, reports } from '../src/db/schema.ts';
import type { Step } from '../src/rooms/zone.ts';
import { ZoneRoom } from '../src/rooms/zone.ts';
import { startServer } from '../src/server.ts';
import { audit } from '../src/services/items.ts';
import { freshDatabase, openDatabase } from './database.ts';
import { grant } from './grant.ts';

class ShovingRoom extends ZoneRoom {
  /** 몇 명만으로 꽉 차는 채널을 만들 수 있다: 정원, 그 가운데 일행의 몫 */
  override maxClients = Number(process.env.ZONE_SIZE ?? CHANNEL_SIZE);
  protected override readonly spare = Number(process.env.ZONE_SPARE ?? SPARE_SEATS);
  protected override readonly saveEvery = 1000;
  protected override readonly holdFor = 3;
  protected override readonly tidyAfter = Number(process.env.ZONE_TIDY ?? 1000);
  protected override readonly tripFor = Number(process.env.ZONE_TRIP ?? 60_000);
  protected override readonly boardingFor = Number(process.env.ZONE_BOARDING ?? BOARDING);
  /** 정한 단계에 처음 이르면 알리고 멈춘다. 시험이 그때 서버를 강제로 끈다 */
  protected override async reached(step: Step): Promise<void> {
    if (process.env.ZONE_HALT !== step) return;
    console.info(`HALT ${step}`);
    await new Promise(() => {});
  }
  override onCreate(options: Parameters<ZoneRoom['onCreate']>[0]): void {
    const { land } = options;
    super.onCreate(options);
    this.onMessage('shove', ({ sessionId }, metres: number) => {
      const player = this.state.players.get(sessionId);
      if (player) player.x += metres;
    });
    this.onMessage('indoors', ({ sessionId }, van?: string) => {
      const player = this.state.players.get(sessionId);
      const home = van || (player?.own ?? '');
      const spot = this.state.campers.get(home)?.spot ?? LOT;
      const { door } = floorplan(FIRST_HOME, land.camps[spot] ?? land.lot);
      if (player) copyBody(player, bodyOf(standing(door.x, door.inside, 0, door.floor, 1, home)));
    });
    this.onMessage('put', ({ sessionId }, [x, z]: [number, number]) => {
      const player = this.state.players.get(sessionId);
      if (player) copyBody(player, bodyOf(standing(x, z, 0)));
    });
    this.onMessage('grant', (client, [item, qty]: [ItemId, number]) => grant(database.db, client, item, qty));
    this.onMessage('audit', async () => ({
      wrong: await audit(database.db),
      people: await database.db
        .select({
          name: characters.name,
          zone: characters.zoneId,
          status: characters.status,
          room: characters.leaseOwner,
        })
        .from(characters)
        .orderBy(characters.name),
      vans: await database.db.select({ zone: campers.zoneId, status: campers.status }).from(campers),
      rooms: (await matchMaker.query({})).map(({ name, roomId, clients }) => ({ name, roomId, clients })),
    }));
    this.onMessage('reports', () => database.db.select().from(reports));
  }
}

// 강제로 꺼진 서버를 되살리는 시험은 앞 서버의 저장소와 포트를 물려준다
// 모든 주소로 열면 이 컴퓨터의 다른 프로그램이 127.0.0.1에만 연 포트와 겹칠 수 있다
const { ZONE_DB, ZONE_PORT, ZONE_LAND } = process.env;
const lands = ZONE_LAND === 'camp' ? { 'neon-shallows': CAMP_LAND, 'salt-highway': CAMP_LAND } : LANDS;
const database = await (ZONE_DB ? openDatabase(ZONE_DB) : freshDatabase());
const server = await startServer(
  { databaseUrl: database.url, host: '127.0.0.1', port: Number(ZONE_PORT ?? 0) },
  ShovingRoom,
  lands,
);
console.info(`PORT ${server.port}\nDB ${database.url}`);
process.stdin.resume();
process.stdin.on('end', async () => {
  await server.close();
  await database.close();
  process.exit(0);
});
