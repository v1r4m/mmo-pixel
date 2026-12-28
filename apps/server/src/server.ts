import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LANDS, ROAD } from '@caravan/content';
import { ROAD_ROOM } from '@caravan/shared';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import type { Config } from './config.ts';
import { connect, migrateDatabase } from './db/client.ts';
import { createApp } from './http/app.ts';
import type { Desk, Zone } from './rooms/zone.ts';
import { offRoad, staffed, ZoneRoom } from './rooms/zone.ts';
import { arrive } from './services/characters.ts';
import { accessOf, arrange, layoutOf, outsideOf } from './services/home.ts';
import { boxOf, holdingsOf, share, stow } from './services/items.ts';
import { claimLease, depart, savePlace, setCamper } from './services/leases.ts';
import { Parties } from './services/session.ts';
import { fileReport, setBlocked } from './services/social.ts';

export interface Running {
  readonly port: number;
  close(): Promise<void>;
}

/** 계정 창구와 지역의 방을 한 포트에서 연다. 시험은 방을 바꿔 끼운다. host를 비우면 모든 주소에서 듣는다 */
export async function startServer(
  { databaseUrl, port, host }: Config & { readonly host?: string },
  room: Zone = ZoneRoom,
  lands: Desk['lands'] = LANDS,
): Promise<Running> {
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
  const desk: Desk = {
    lands,
    parties: new Parties(),
    arrive: (token) => arrive(db, token),
    setBlocked: (...who) => setBlocked(db, ...who),
    claimLease: (...who) => claimLease(db, ...who),
    depart: (...what) => depart(db, ...what),
    savePlace: (...place) => savePlace(db, ...place),
    holdingsOf: (who) => holdingsOf(db, who),
    stow: (...what) => stow(db, ...what),
    boxOf: (camperId) => boxOf(db, camperId),
    share: (...what) => share(db, ...what),
    layoutOf: (camperId) => layoutOf(db, camperId),
    arrange: (...what) => arrange(db, ...what),
    setCamper: (...what) => setCamper(db, ...what),
    outsideOf: (id) => outsideOf(db, id),
    accessOf: (id) => accessOf(db, id),
    fileReport: (report) => fileReport(db, report),
  };
  // 길 위의 방에는 서버가 태운 사람만 들어온다
  game.define(ROAD_ROOM, offRoad(room, desk), { land: ROAD });
  for (const [id, land] of Object.entries(lands)) {
    // 채널이 여럿이면 붐비는 곳부터 채운다. 자리를 비워 두고 다시 들어오는 사람도 있던 채널로 돌아간다
    game.define(id, staffed(room, desk, id), { land }).sortBy({ clients: -1 });
  }
  await game.listen(port, host);
  return {
    port: (http.address() as AddressInfo).port,
    async close() {
      await game.gracefullyShutdown(false);
      http.closeIdleConnections();
      await close();
    },
  };
}
