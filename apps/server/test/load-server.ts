/**
 * 봇 시험(`pnpm bots`)이 띄우는 서버. 방은 실제 것이고, 틱마다 걸린 시간만 잰다.
 * 새 데이터베이스로 켠다. 표준 입력으로 `begin`이 오면 재기 시작하고, `end`가 오면 잰 것을 적고,
 * 닫히면 남은 자료를 살펴본 결과를 적고 지운다
 */
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { FIRST_HOME } from '@caravan/shared';
import { isNotNull, sum } from 'drizzle-orm';
import { characters, furniture, itemStacks } from '../src/db/schema.ts';
import { ZoneRoom } from '../src/rooms/zone.ts';
import { startServer } from '../src/server.ts';
import { audit } from '../src/services/items.ts';
import { freshDatabase } from './database.ts';
import { grant } from './grant.ts';

/** 틱마다 한 일의 시간, ms. 상태를 묶어 보내는 것까지 들어간다 */
let work: number[] = [];
/** 방마다 이어진 틱 사이의 간격, ms */
let gaps: number[] = [];
let people = { most: 0, sum: 0 };

/** 봇마다 받는 물건의 수. 옮기고 놓기만 하므로 처음 가구와 더한 수가 끝까지 그대로여야 한다 */
const GIVEN = 20;

class TimedRoom extends ZoneRoom {
  /** 봇은 일행을 따라오지 않으므로 정원을 모두 연다 */
  protected override readonly spare = 0;

  override onCreate(options: Parameters<ZoneRoom['onCreate']>[0]): void {
    super.onCreate(options);
    this.onMessage('grant', (client) => grant(database.db, client, 'lamp', GIVEN));
  }

  /** 봇은 집을 찾아가지 않으므로 어디서든 창고와 상자를 연다 */
  protected override reachesStorage(): boolean {
    return true;
  }

  protected override reachesBox(): boolean {
    return true;
  }

  override setFixedTimestep(...[step, ...rest]: Parameters<ZoneRoom['setFixedTimestep']>): void {
    let last: number | undefined;
    super.setFixedTimestep(
      (context) => {
        const began = performance.now();
        step(context);
        work.push(performance.now() - began);
        if (last !== undefined) gaps.push(began - last);
        last = began;
        people.most = Math.max(people.most, this.clients.length);
        people.sum += this.clients.length;
      },
      ...rest,
    );
  }
}

const say = (kind: string, what: unknown): void => console.info(`${kind} ${JSON.stringify(what)}`);

const database = await freshDatabase();
const server = await startServer({ databaseUrl: database.url, host: '127.0.0.1', port: 0 }, TimedRoom);
const loop = monitorEventLoopDelay({ resolution: 5 });
let cpu = process.cpuUsage();
let began = performance.now();
say('READY', { port: server.port });

for await (const line of createInterface({ input: process.stdin })) {
  if (line === 'begin') {
    work = [];
    gaps = [];
    people = { most: 0, sum: 0 };
    loop.reset();
    loop.enable();
    cpu = process.cpuUsage();
    began = performance.now();
  } else if (line === 'end') {
    const { user, system } = process.cpuUsage(cpu);
    const ms = performance.now() - began;
    say('TICKS', {
      ms,
      work,
      gaps,
      people: { most: people.most, mean: people.sum / work.length },
      loop: loop.percentile(99) / 1e6,
      cpu: (user + system) / 1000 / ms,
      memory: process.memoryUsage().rss / 2 ** 20,
    });
  }
}
await server.close();
const [made, held, wrong, placed, [stacks]] = await Promise.all([
  database.db.$count(characters),
  database.db.$count(characters, isNotNull(characters.leaseOwner)),
  audit(database.db),
  database.db.$count(furniture),
  database.db.select({ total: sum(itemStacks.qty) }).from(itemStacks),
]);
await database.close();
say('LEFT', {
  made,
  held,
  wrong,
  astray: Number(stacks?.total ?? 0) + placed - made * (GIVEN + FIRST_HOME.length),
});
process.exit(0);
