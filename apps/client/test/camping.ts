import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { CAMP_LAND } from '@caravan/content';
import type { Camper, Mover, Steer } from '@caravan/shared';
import { FIRST_HOME, floorplan } from '@caravan/shared';
import { afterAll, beforeAll, expect } from 'vitest';
import type { ZoneLink } from '../src/net/zone.ts';
import { enterZone } from '../src/net/zone.ts';

export const SERVER = join(import.meta.dirname, '../../server');
export const STILL: Steer = { x: 0, z: 0, slow: false };
export const IN: Steer = { x: 0, z: -1, slow: false };
export const OUT: Steer = { x: 0, z: 1, slow: false };
export const PATIENCE = 30_000;
export const SPOTS = CAMP_LAND.camps.length;

let server: ChildProcess;
let url = '';
export const links: ZoneLink[] = [];

// 자리는 12곳뿐이라 이것을 부르는 파일마다 서버를 따로 띄우고, 시험을 차례로 돌린다
beforeAll(async () => {
  server = spawn(process.execPath, ['test/zone-server.ts'], {
    cwd: SERVER,
    env: { ...process.env, ZONE_LAND: 'camp' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  url = await new Promise((done, fail) => {
    server.stdout?.on('data', (text: Buffer) => {
      const found = /PORT (\d+)/.exec(text.toString());
      if (found) done(`http://127.0.0.1:${found[1]}`);
    });
    server.on('exit', (code) => fail(new Error(`시험 서버가 꺼졌다: ${code}`)));
  });
}, 20_000);
afterAll(async () => {
  const gone = new Promise((done) => server.on('exit', done));
  server.stdin?.end();
  expect(await gone).toBe(0);
});

export interface Guest {
  link: ZoneLink;
  readonly enter: () => Promise<ZoneLink>;
  /** 서버의 답으로 고쳐진 거리, m */
  corrections: number[];
}

export async function guest(): Promise<Guest> {
  const made = (await (await fetch(`${url}/auth/guest`, { method: 'POST' })).json()) as { token: string };
  const enter = async (): Promise<ZoneLink> => {
    const link = await enterZone({ url, token: made.token, zone: 'neon-shallows', land: CAMP_LAND });
    links.push(link);
    await link.look;
    return link;
  };
  const link = await enter();
  const corrections: number[] = [];
  link.onCorrect((metres) => corrections.push(metres));
  return { link, enter, corrections };
}

/** 모두를 함께 ms 동안 화면처럼 돌린다. 적지 않은 사람은 서 있는다 */
export async function play(ms: number, steers: ReadonlyMap<ZoneLink, Steer> = new Map()): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    for (const link of links)
      if (link.alive) at.set(link, link.frame(performance.now(), steers.get(link) ?? STILL));
    await new Promise((done) => setTimeout(done, 1000 / 60));
  }
}
export const at = new WeakMap<ZoneLink, Mover | null>();
/** 화면의 값에는 고친 거리를 좁히다 남은 아주 작은 꼬리가 있다 */
export function where(link: ZoneLink): Partial<Mover> {
  const { within = Number.NaN, y = Number.NaN, home } = at.get(link) ?? {};
  return {
    within: Math.round(within * 1e6) / 1e6,
    y: Math.round(y * 1e6) / 1e6,
    ...(home !== undefined && { home }),
  };
}
export async function until(what: string, there: () => boolean, ms = 6000): Promise<void> {
  const end = performance.now() + ms;
  while (!there()) {
    if (performance.now() > end) throw new Error(`기다려도 되지 않았다: ${what}`);
    await play(50);
  }
}

export const campers = (link: ZoneLink): Map<string, Camper> => new Map(link.campers);
export const mine = (link: ZoneLink): Camper | undefined => campers(link).get(link.own);
export const doorOf = ({ spot }: { spot: number }) =>
  floorplan(FIRST_HOME, CAMP_LAND.camps[spot] ?? CAMP_LAND.lot).door;
export const before = (link: ZoneLink, camper: Camper | undefined): void => {
  if (!camper) throw new Error('차가 없다');
  link.room.send('put', [doorOf(camper).x, 0.9]);
};
export const sees = (link: ZoneLink, who: ZoneLink): boolean =>
  [...link.others()].some(([id]) => id === who.room.sessionId);
