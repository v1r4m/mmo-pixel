/**
 * 부하 봇.
 *   pnpm bots <수> <분>
 * 새 데이터베이스로 서버를 따로 띄우고, 봇이 20Hz로 걷고 구르고 말하고 끊겼다 돌아온다.
 * `pnpm db:up`이 먼저 필요하다. 기준(틱 p99 25ms, 탈 0건)을 넘지 못하면 실패한다
 */
import { TICK_RATE } from '@caravan/shared';
import { percentile, run, slow, wrong } from './run.ts';

const [count, minutes] = process.argv.slice(2).map(Number);
if (!count || !minutes || !Number.isInteger(count) || count < 0 || minutes < 0) {
  console.error('쓰는 법: pnpm bots <수> <분>');
  process.exit(1);
}

const ms = (value: number): string => value.toFixed(1);
const spread = (values: readonly number[]): string =>
  [0.5, 0.95, 0.99, 1].map((p) => ms(percentile(values, p))).join(' / ');

console.info(`봇 ${count}명, ${minutes}분`);
let minute = 0;
const outcome = await run(count, minutes * 60, {
  onMinute: ({ rejoined, troubles }) =>
    console.info(`  ${++minute}분: 다시 들어옴 ${rejoined}, 탈 ${troubles.length}`),
});
const { ticks, tally, left } = outcome;
console.info(`
ms (중앙값 / p95 / p99 / 최대)
  틱이 한 일      ${spread(ticks.work)}   (${ticks.work.length}틱)
  틱 사이        ${spread(ticks.gaps)}   (바른 값 ${1000 / TICK_RATE})
  봇이 받은 간격  ${spread(tally.gaps)}
  답이 온 시간    ${spread(tally.pings)}
방의 사람 평균 ${ms(ticks.people.mean)}, 최대 ${ticks.people.most} · CPU 코어 ${(ticks.cpu * 100).toFixed(0)}% · 메모리 ${ticks.memory.toFixed(0)}MB · 이벤트 루프 p99 ${ms(ticks.loop)}ms
입력 ${tally.sent} · 말 ${tally.said}(전해짐 ${tally.heard}, 빨라서 막힘 ${tally.hushed}) · 다시 들어옴 ${tally.rejoined}
저장된 사람 ${left.made}, 남은 권한 ${left.held} · 물건 옮김 ${tally.stowed}, 나눔 ${tally.shared}, 일행이 됨 ${tally.joined}(말 ${tally.whispered}), 가구 놓고 옮기고 치움 ${tally.arranged}, 장부와 다른 곳 ${left.wrong.length}, 늘거나 준 물건 ${left.astray}`);
const why = [...slow(outcome), ...wrong(outcome, count)];
console.info(why.length ? `\n실패\n  ${why.join('\n  ')}` : '\n통과');
process.exit(why.length ? 1 : 0);
