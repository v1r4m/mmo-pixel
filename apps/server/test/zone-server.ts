/**
 * 클라이언트의 접속 시험이 띄우는 서버. 새 데이터베이스로 켜고, 표준 입력이 닫히면 지우고 끝낸다.
 * 방에는 사람을 미는 메시지와 쌓인 신고를 보는 메시지가 더 있다
 */
import { reports } from '../src/db/schema.ts';
import { ZoneRoom } from '../src/rooms/zone.ts';
import { startServer } from '../src/server.ts';
import { freshDatabase } from './database.ts';

class ShovingRoom extends ZoneRoom {
  override onCreate(options: Parameters<ZoneRoom['onCreate']>[0]): void {
    super.onCreate(options);
    this.onMessage('shove', ({ sessionId }, metres: number) => {
      const player = this.state.players.get(sessionId);
      if (player) player.x += metres;
    });
    this.onMessage('reports', () => database.db.select().from(reports));
  }
}

const database = await freshDatabase();
const server = await startServer({ databaseUrl: database.url, port: 0 }, ShovingRoom);
console.info(`PORT ${server.port}`);
process.stdin.resume();
process.stdin.on('end', async () => {
  await server.close();
  await database.close();
  process.exit(0);
});
