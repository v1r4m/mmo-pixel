import { CHANNEL_SIZE } from '@caravan/shared';
import { expect, test } from 'vitest';
import type { Outcome } from '../bots/run.ts';
import { percentile, run, slow, wrong } from '../bots/run.ts';

test('봇이 잠깐 살아도 걷고 말하고 끊겼다 돌아온다', async () => {
  // 정원을 꽉 채운다: 새로 고친 사람이 다른 방으로 밀려나면 걸린다
  const outcome = await run(CHANNEL_SIZE, 4, { churn: 6 });
  // 빠르기는 다른 시험과 함께 도는 여기서 재지 않는다. `pnpm bots`가 잰다
  expect(wrong(outcome, CHANNEL_SIZE)).toEqual([]);
  expect(outcome.ticks.work.length).toBeGreaterThan(60);
  expect(outcome.tally.rejoined).toBeGreaterThan(0);
  expect(outcome.tally.stowed).toBeGreaterThan(0);
  expect(outcome.tally.arranged).toBeGreaterThan(0);
  expect(outcome.tally.sent).toBeGreaterThan(CHANNEL_SIZE * 20 * 2);
}, 30_000);

test('느리거나 탈이 나면 통과시키지 않는다', () => {
  const good: Outcome = {
    ticks: {
      ms: 1000,
      work: [1, 2],
      gaps: [50, 51],
      people: { most: 1, mean: 1 },
      loop: 1,
      cpu: 0.1,
      memory: 1,
    },
    tally: {
      sent: 1,
      said: 0,
      heard: 0,
      hushed: 0,
      stowed: 0,
      shared: 0,
      joined: 0,
      whispered: 0,
      arranged: 0,
      rejoined: 0,
      gaps: [],
      pings: [],
      troubles: [],
    },
    left: { made: 1, held: 0, wrong: [], astray: 0 },
  };
  const { ticks, tally } = good;
  const verdict = (outcome: Outcome, count: number) => [...slow(outcome), ...wrong(outcome, count)];
  expect(verdict(good, 1)).toEqual([]);
  expect(verdict({ ...good, ticks: { ...ticks, work: [1, 30] } }, 1)).toHaveLength(1);
  expect(verdict({ ...good, ticks: { ...ticks, gaps: [50, 80] } }, 1)).toHaveLength(1);
  expect(verdict({ ...good, ticks: { ...ticks, work: [], gaps: [] } }, 1)).toHaveLength(2);
  expect(verdict({ ...good, ticks: { ...ticks, people: { most: 1, mean: 0.5 } } }, 1)).toHaveLength(1);
  expect(verdict({ ...good, tally: { ...tally, troubles: ['끊김'] } }, 1)).toHaveLength(1);
  expect(verdict({ ...good, left: { made: 2, held: 1, wrong: [{}], astray: -3 } }, 1)).toHaveLength(4);
});

test('백분위', () => {
  const values = Array.from({ length: 100 }, (_, i) => 100 - i);
  expect([0, 0.5, 0.99, 1].map((p) => percentile(values, p))).toEqual([1, 51, 100, 100]);
});
