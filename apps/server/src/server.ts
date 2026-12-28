import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LANDS } from '@caravan/content';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import type { Config } from './config.ts';
import { connect, migrateDatabase } from './db/client.ts';
import { createApp } from './http/app.ts';
import type { Zone } from './rooms/zone.ts';
import { staffed, ZoneRoom } from './rooms/zone.ts';
import { arrive } from './services/characters.ts';
import { claimLease, savePlace } from './services/leases.ts';
import { fileReport, setBlocked } from './services/social.ts';

export interface Running {
  readonly port: number;
  close(): Promise<void>;
}

/** 계정 창구와 지역의 방을 한 포트에서 연다. 시험은 방을 바꿔 끼운다 */
export async function startServer({ databaseUrl, port }: Config, room: Zone = ZoneRoom): Promise<Running> {
  await migrateDatabase(databaseUrl);
  const { db, close } = connect(databaseUrl);
  const http = createServer();
  const game = new Server({
    greet: false,
    // 끄는 순서는 index.ts가 정한다
    gracefullyShutdown: false,
    transport: new WebSocketTransport({ server: http }),
    express: (app) => {
      app.disable('x-powered-by');
      app.use(createApp(db));
    },
  });
  const zone = staffed(room, {
    arrive: (token) => arrive(db, token),
    setBlocked: (...who) => setBlocked(db, ...who),
    claimLease: (...who) => claimLease(db, ...who),
    savePlace: (...place) => savePlace(db, ...place),
    fileReport: (report) => fileReport(db, report),
  });
  for (const [id, land] of Object.entries(LANDS)) game.define(id, zone, { land });
  await game.listen(port);
  return {
    port: (http.address() as AddressInfo).port,
    async close() {
      await game.gracefullyShutdown(false);
      http.closeIdleConnections();
      await close();
    },
  };
}
