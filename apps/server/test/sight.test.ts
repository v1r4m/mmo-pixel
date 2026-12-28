import { createRng } from '@caravan/shared';
import { expect, test } from 'vitest';
import { CELL, Sight, SLACK } from '../src/systems/sight.ts';

interface Dot {
  x: number;
  z: number;
}

/** 둘러보고 새로 보인 수와 사라진 수를 돌려준다 */
function look(sight: Sight<Dot>, me: Dot, everyone: Dot[]): [came: number, gone: number] {
  let [came, gone] = [0, 0];
  sight.look(
    me,
    everyone,
    () => came++,
    () => gone++,
  );
  return [came, gone];
}

test('아무렇게나 돌아다녀도 22m 안은 늘 보이고, 두 칸과 여유보다 먼 사람은 보이지 않는다', () => {
  const rng = createRng(3);
  const people = Array.from({ length: 40 }, (): Dot => ({ x: rng() * 160 - 80, z: rng() * 120 - 60 }));
  const sights = people.map(() => new Sight<Dot>());
  let changes = 0;
  const wrong: string[] = [];
  for (let tick = 0; tick < 2000; tick++) {
    for (const dot of people) {
      dot.x += (rng() - 0.5) * 2;
      dot.z += (rng() - 0.5) * 2;
    }
    people.forEach((me, i) => {
      const sight = sights[i] as Sight<Dot>;
      const [came, gone] = look(sight, me, people);
      changes += came + gone;
      if (sight.seen.has(me)) wrong.push(`${tick}: 나를 센다`);
      for (const who of people) {
        if (who === me) continue;
        const far = Math.max(Math.abs(who.x - me.x), Math.abs(who.z - me.z));
        const seen = sight.seen.has(who);
        if (far < CELL - SLACK ? !seen : far > 2 * CELL + 2 * SLACK && seen) wrong.push(`${tick}: ${far}`);
      }
    });
  }
  expect(wrong).toEqual([]);
  expect(changes).toBeGreaterThan(1000);
});

test('경계에서 서성여도 깜빡이지 않는다: 나도, 상대도', () => {
  const still = { x: 1, z: 1 };
  const pacing = { x: 0, z: 1 };
  const [mine, theirs] = [new Sight<Dot>(), new Sight<Dot>()];
  // 상대가 내 이웃 칸의 끝(48m)을 넘나든다
  pacing.x = 47.9;
  expect(look(mine, still, [still, pacing])).toEqual([1, 0]);
  for (const x of [48.1, 47.9, 49.9, 48]) {
    pacing.x = x;
    expect(look(mine, still, [still, pacing])).toEqual([0, 0]);
  }
  pacing.x = 50.1;
  expect(look(mine, still, [still, pacing])).toEqual([0, 1]);
  // 내가 칸의 끝(24m)을 넘나든다. 상대는 왼쪽 이웃 칸에 있다
  still.x = -20;
  pacing.x = 23.9;
  expect(look(theirs, pacing, [still, pacing])).toEqual([1, 0]);
  for (const x of [24.1, 23.9, 25.9]) {
    pacing.x = x;
    expect(look(theirs, pacing, [still, pacing])).toEqual([0, 0]);
  }
  pacing.x = 26.1;
  expect(look(theirs, pacing, [still, pacing])).toEqual([0, 1]);
});
