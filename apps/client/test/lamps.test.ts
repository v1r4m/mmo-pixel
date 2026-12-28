import { Object3D, PointLight, Scene } from 'three/webgpu';
import { expect, test } from 'vitest';
import { importance, LAMP_SLOTS, Lamp, LampPool, shares } from '../src/engine/lamps.ts';

const FOCUS = { x: 0, y: 1, z: 0 };

test('12개까지는 모두 온전히 켠다', () => {
  expect(shares([5, 1, 3], 12)).toEqual([1, 1, 1]);
  expect(shares([5, 0, 3], 12)).toEqual([1, 0, 1]);
});

test('자리를 다투는 빛은 바뀌는 순간 둘 다 꺼져 있다', () => {
  const [a = 1, b = 1] = shares([1.0001, 1, 9], 2);
  expect(a).toBeLessThan(0.001);
  expect(b).toBe(0);
});

test('먼 빛과 약한 빛이 먼저 밀린다', () => {
  const lamp = { power: 10, reach: 8 };
  const near = importance(lamp, { x: 2, y: 2, z: 0 }, FOCUS);
  expect(importance(lamp, { x: 14, y: 2, z: 0 }, FOCUS)).toBeLessThan(near);
  expect(importance({ power: 2, reach: 8 }, { x: 2, y: 2, z: 0 }, FOCUS)).toBeLessThan(near);
  expect(importance(lamp, { x: 40, y: 2, z: 0 }, FOCUS)).toBe(0);
});

/** 1m마다 등이 하나씩, 60m */
function street(): { pool: LampPool; lights: PointLight[] } {
  const scene = new Scene();
  for (let i = 0; i < 60; i++) {
    const holder = new Object3D();
    holder.position.x = i;
    holder.add(new Lamp(0xffffff, 6 + (i % 5), 8, i === 30));
    scene.add(holder);
  }
  const pool = new LampPool(scene);
  const lights = scene.children.filter((o): o is PointLight => o instanceof PointLight);
  return { pool, lights };
}

/** 자리 순서와 무관한, 켜진 빛의 목록 */
const lit = (lights: readonly PointLight[]): Map<number, number> =>
  new Map(lights.filter((l) => l.intensity > 0).map((l) => [Math.round(l.position.x), l.intensity]));

test('걸어가는 동안 빛의 수는 그대로이고 밝기가 튀지 않는다', () => {
  const { pool, lights } = street();
  expect(lights).toHaveLength(LAMP_SLOTS);
  let before: Map<number, number> | null = null;
  for (let x = 0; x < 60; x += 0.05) {
    pool.update({ ...FOCUS, x });
    const now = lit(lights);
    expect(now.size).toBeLessThanOrEqual(LAMP_SLOTS);
    for (const at of new Set([...now.keys(), ...(before?.keys() ?? [])])) {
      if (before) expect(Math.abs((now.get(at) ?? 0) - (before.get(at) ?? 0))).toBeLessThan(1);
    }
    before = now;
  }
});

test('어디를 거쳐 왔든 같은 자리에서는 같은 빛이 켜진다', () => {
  const [a, b] = [street(), street()];
  for (let x = 0; x < 25; x += 0.5) a.pool.update({ ...FOCUS, x });
  a.pool.update({ ...FOCUS, x: 25 });
  b.pool.update({ ...FOCUS, x: 25 });
  const sorted = (m: Map<number, number>) => [...m].sort(([p], [q]) => p - q);
  expect(sorted(lit(a.lights))).toEqual(sorted(lit(b.lights)));
});

test('그림자를 드리우는 등은 하나뿐이고 언제나 켜져 있다', () => {
  const { pool, lights } = street();
  pool.update({ ...FOCUS, x: 25 });
  const casters = lights.filter((l) => l.castShadow);
  expect(casters).toHaveLength(1);
  expect(casters[0]?.position.x).toBe(30);
  const scene = new Scene();
  scene.add(new Lamp(0xffffff, 1, 1, true), new Lamp(0xffffff, 1, 1, true));
  expect(() => new LampPool(scene)).toThrow();
});

test('자리를 정한 등은 다른 등이 많아도 늘 그 자리에서 켜진다', () => {
  const scene = new Scene();
  for (let i = 0; i < 30; i++) scene.add(new Lamp(0xffffff, 50, 8));
  const weak = new Lamp(0xffffff, 1, 8, false, 2);
  weak.position.x = 3;
  scene.add(weak);
  const pool = new LampPool(scene);
  pool.update(FOCUS);
  const [light] = pool.fixed([2]);
  expect(light?.position.x).toBe(3);
  expect(light?.intensity).toBe(1);
});

test('두 등이 같은 자리를 정하면 알린다', () => {
  const scene = new Scene();
  scene.add(new Lamp(0xffffff, 1, 8, true), new Lamp(0xffffff, 1, 8, false, 0));
  expect(() => new LampPool(scene)).toThrow();
});
