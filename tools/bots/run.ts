import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { CHANNEL_SIZE, TICK_RATE } from '@caravan/shared';
import type { Tally } from './bot.ts';
import { Bot, newTally } from './bot.ts';

const SERVER = join(import.meta.dirname, '../../apps/server');

/** 서버가 잰 것 */
export interface Ticks {
  readonly ms: number;
  readonly work: readonly number[];
  readonly gaps: readonly number[];
  readonly people: { readonly most: number; readonly mean: number };
  readonly loop: number;
  readonly cpu: number;
  readonly memory: number;
}

export interface Outcome {
  readonly ticks: Ticks;
  readonly tally: Tally;
  /** 끝난 뒤 저장소에 남은 사람의 수와, 내려놓지 않은 권한의 수 */
  readonly left: {
    readonly made: number;
    readonly held: number;
    /** 장부의 합과 가진 것이 다른 곳 */
    readonly wrong: readonly unknown[];
    /** 나눠 준 것보다 늘거나 준 수 */
    readonly astray: number;
  };
}

export const percentile = (values: readonly number[], p: number): number => {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? Number.NaN;
};

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** 새 서버를 따로 띄우고 봇 count명을 seconds초 동안 살게 한다 */
export async function run(
  count: number,
  seconds: number,
  { churn = 90, onMinute = () => {} }: { churn?: number; onMinute?: (tally: Tally) => void } = {},
): Promise<Outcome> {
  const server = spawn(process.execPath, ['test/load-server.ts'], {
    cwd: SERVER,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const heard = new Map<string, (value: unknown) => void>();
  const lost: ((error: Error) => void)[] = [];
  createInterface({ input: server.stdout }).on('line', (line) => {
    const [kind = '', json = ''] = line.split(/ (.*)/s);
    heard.get(kind)?.(json && JSON.parse(json));
  });
  const next = <T>(kind: string): Promise<T> => {
    const answer = new Promise<T>((done, fail) => {
      heard.set(kind, done as (value: unknown) => void);
      lost.push(fail);
    });
    answer.catch(() => {});
    return answer;
  };
  const down = new Promise<number | null>((done) => server.on('exit', done));
  void down.then((code) => {
    for (const fail of lost) fail(new Error(`서버가 꺼졌다: ${code}`));
  });

  try {
    const { port } = await next<{ port: number }>('READY');
    const tally = newTally();
    const bots = Array.from(
      { length: count },
      (_, i) => new Bot(`http://127.0.0.1:${port}`, i + 1, tally, churn),
    );
    await Promise.all(bots.map((bot) => bot.start()));
    // 한꺼번에 들어온 북새통은 빼고 잰다
    await wait(1000);
    server.stdin.write('begin\n');
    const minutes = setInterval(() => onMinute(tally), 60_000);
    // 서버가 꺼지면 끝까지 기다리지 않는다
    const early = await Promise.race([wait(seconds * 1000).then(() => false), down.then(() => true)]);
    clearInterval(minutes);
    if (early) throw new Error('재는 동안 서버가 꺼졌다');
    const ticks = next<Ticks>('TICKS');
    server.stdin.write('end\n');
    const measured = await ticks;
    await Promise.all(bots.map((bot) => bot.stop()));
    const left = next<Outcome['left']>('LEFT');
    server.stdin.end();
    return { ticks: measured, tally, left: await left };
  } finally {
    server.stdin.end();
    await down;
  }
}

/** 틱이 느린 까닭. 비면 통과다 */
export function slow({ ticks }: Outcome): string[] {
  const why: string[] = [];
  const p99 = percentile(ticks.work, 0.99);
  if (!(p99 <= 25)) why.push(`틱 p99 ${p99.toFixed(1)}ms > 25ms`);
  // 틱이 짧아도 드물게 돌면 느린 서버다
  const late = percentile(ticks.gaps, 0.99) - 1000 / TICK_RATE;
  if (!(late <= 25)) why.push(`틱이 밀린 시간 p99 ${late.toFixed(1)}ms > 25ms`);
  return why;
}

/** 빠르기와 상관없이 잘못된 것. 비면 통과다 */
export function wrong({ ticks, tally, left }: Outcome, count: number): string[] {
  const why: string[] = [];
  if (tally.troubles.length)
    why.push(`탈 ${tally.troubles.length}건: ${tally.troubles.slice(0, 5).join(' / ')}`);
  // 새로 고친 사람이 다른 방으로 밀려나면 무리가 갈라진다. 한 방에 다 들어갈 수 있으면 한 방에 있어야 한다
  if (count <= CHANNEL_SIZE && !(ticks.people.mean >= count * 0.9))
    why.push(`${count}명이 갈라졌다: 방마다 평균 ${ticks.people.mean.toFixed(1)}명`);
  if (left.made !== count) why.push(`사람 ${count}명이 ${left.made}명으로 저장됐다`);
  if (left.wrong.length) why.push(`장부와 다른 곳 ${left.wrong.length}: ${JSON.stringify(left.wrong[0])}`);
  if (left.astray) why.push(`물건이 ${left.astray}개 늘거나 줄었다`);
  if (left.held) why.push(`모두 나갔는데 권한 ${left.held}개가 남았다`);
  return why;
}
