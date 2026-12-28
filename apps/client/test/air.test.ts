import { expect, test } from 'vitest';
import { weatherAt } from '../src/world/air.ts';

const brightness = (c: { r: number; g: number; b: number }): number => c.r + c.g + c.b;

test('하루가 끊김 없이 이어진다', () => {
  for (let i = 0; i < 24 * 20; i++) {
    const [a, b] = [weatherAt(i / 20, 'clear'), weatherAt(((i + 1) / 20) % 24, 'clear')];
    expect(Math.abs(brightness(a.fog) - brightness(b.fog))).toBeLessThan(0.08);
    expect(Math.abs(a.power - b.power)).toBeLessThan(0.1);
    expect(a.from.y).toBeGreaterThan(0.2);
  }
});

test('안개는 검지 않고, 궂은 날 짙어진다', () => {
  for (const hour of [0, 6, 13, 18.5, 22]) {
    const clear = weatherAt(hour, 'clear');
    expect(brightness(clear.fog)).toBeGreaterThan(0.1);
    for (const weather of ['rain', 'fog', 'dust'] as const) {
      expect(weatherAt(hour, weather).density).toBeGreaterThan(clear.density);
      expect(weatherAt(hour, weather).power).toBeLessThan(clear.power);
    }
  }
});
