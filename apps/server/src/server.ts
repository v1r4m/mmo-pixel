import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LANDS } from '@caravan/content';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import type { Config } from './config.ts';
import { connect, migrateDatabase } from './db/client.ts';
import { createApp } from './http/app.ts';
import type { Zone } from './rooms/zone.ts';
import { staffed, ZoneRoom } from './rooms/zone.ts';
import { arrive } from './services/characters.ts';
import { arrange, layoutOf, outsideOf } from './services/home.ts';
import { boxOf, holdingsOf, share, stow } from './services/items.ts';
import { claimLease, savePlace, setCamper } from './services/leases.ts';
import { Parties } from './services/session.ts';
import { fileReport, setBlocked } from './services/social.ts';

export interface Running {
  readonly port: number;
  close(): Promise<void>;
}

/** 계정 창구와 지역의 방을 한 포트에서 연다. 시험은 방을 바꿔 끼운다 */
export async function startServer({ databaseUrl, port }: Config, room: Zone = ZoneRoom): Promise<Running> {
  await migrateDatabase(databaseUrl);
  const { db, close } = connect(databaseUrl);
  // 채널은 서버가 고른다. 방을 마음대로 만들거나 번호로 들어오지 못하게 한다
  matchMaker.controller.exposedMethods = ['joinOrCreate'];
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
    parties: new Parties(),
    arrive: (token) => arrive(db, token),
    setBlocked: (...who) => setBlocked(db, ...who),
    claimLease: (...who) => claimLease(db, ...who),
    savePlace: (...place) => savePlace(db, ...place),
    holdingsOf: (who) => holdingsOf(db, who),
    stow: (...what) => stow(db, ...what),
    boxOf: (camperId) => boxOf(db, camperId),
    share: (...what) => share(db, ...what),
    layoutOf: (camperId) => layoutOf(db, camperId),
    arrange: (...what) => arrange(db, ...what),
    setCamper: (...what) => setCamper(db, ...what),
    outsideOf: (id) => outsideOf(db, id),
    fileReport: (report) => fileReport(db, report),
  });
  for (const [id, land] of Object.entries(LANDS)) {
    // 채널이 여럿이면 붐비는 곳부터 채운다. 자리를 비워 두고 다시 들어오는 사람도 있던 채널로 돌아간다
    game.define(id, zone, { land }).sortBy({ clients: -1 });
  }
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
