/**
 * 클라이언트의 접속 시험이 띄우는 서버. 새 데이터베이스로 켜고, 표준 입력이 닫히면 지우고 끝낸다.
 * 방에는 사람을 미는 메시지와 쌓인 신고를 보는 메시지가 더 있다
 */

import type { ItemId } from '@caravan/content';
import { bodyOf, copyBody, standing } from '@caravan/shared';
import { reports } from '../src/db/schema.ts';
import { ZoneRoom } from '../src/rooms/zone.ts';
import { startServer } from '../src/server.ts';
import { freshDatabase, openDatabase } from './database.ts';
import { grant } from './grant.ts';

class ShovingRoom extends ZoneRoom {
  protected override readonly saveEvery = 1000;
  protected override readonly holdFor = 3;
  override onCreate(options: Parameters<ZoneRoom['onCreate']>[0]): void {
    super.onCreate(options);
    this.onMessage('shove', ({ sessionId }, metres: number) => {
      const player = this.state.players.get(sessionId);
      if (player) player.x += metres;
    });
    this.onMessage('indoors', ({ sessionId }) => {
      const player = this.state.players.get(sessionId);
      const door = options.land.place.home?.door;
      if (player && door) copyBody(player, bodyOf({ ...standing(door.x, door.inside, 0), within: 1 }));
    });
    this.onMessage('grant', (client, [item, qty]: [ItemId, number]) => grant(database.db, client, item, qty));
    this.onMessage('reports', () => database.db.select().from(reports));
  }
}

// 강제로 꺼진 서버를 되살리는 시험은 앞 서버의 저장소와 포트를 물려준다
const { ZONE_DB, ZONE_PORT } = process.env;
const database = await (ZONE_DB ? openDatabase(ZONE_DB) : freshDatabase());
const server = await startServer({ databaseUrl: database.url, port: Number(ZONE_PORT ?? 0) }, ShovingRoom);
console.info(`PORT ${server.port}\nDB ${database.url}`);
process.stdin.resume();
process.stdin.on('end', async () => {
  await server.close();
  await database.close();
  process.exit(0);
});
