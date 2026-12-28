import { expect, test } from 'vitest';
import { SIGNS, type SignId } from '../src/world/neon.ts';

const FPS = 60;

test.each(Object.keys(SIGNS) as SignId[])('%s: 밝기는 0..1이고 1초에 3번 넘게 번쩍이지 않는다', (id) => {
  for (const pulse of SIGNS[id].pulses) {
    for (const seed of [0, 1, 37]) {
      const levels = Array.from({ length: FPS * 60 }, (_, i) => pulse(i / FPS, seed));
      expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...levels)).toBeLessThanOrEqual(1);
      // 어두워졌다 다시 밝아지는 순간을 한 번으로 센다
      const flashes = levels.flatMap((v, i) => (v - (levels[i - 1] ?? v) > 0.2 ? [i] : []));
      for (const start of flashes)
        expect(flashes.filter((i) => i >= start && i < start + FPS).length).toBeLessThanOrEqual(3);
      expect(pulse(12.34, seed)).toBe(pulse(12.34, seed));
    }
  }
});
