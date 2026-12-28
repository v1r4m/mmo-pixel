import type { Look } from '@caravan/shared';
import { createRng, LOOK_SIZES, TEXELS_PER_METER } from '@caravan/shared';
import type { LookBank } from '../looks/bank.ts';
import type { Person } from '../looks/people.ts';
import type { Clip } from '../looks/sheet.ts';
import { CLIPS } from '../looks/sheet.ts';
import type { Ground } from './hero.ts';
import { free } from './hero.ts';

/** m/s */
const SPEED = { idle: 0, walk: 1.5, run: 3.3 } as const;
/** 오가는 길의 가장 긴 길이와 쓸 만한 가장 짧은 길이, m */
const [LONG, SHORT] = [6, 1.2];

interface Walker {
  readonly person: Person;
  readonly left: number;
  readonly length: number;
  readonly clip: Extract<Clip, 'idle' | 'walk' | 'run'>;
  readonly late: number;
}

/** 재단이 모두 다른 외형. 시트를 함께 쓰지 못하므로 메모리에는 가장 나쁜 경우다 */
export function strangers(count: number, seed: number): Look[] {
  const rng = createRng(seed);
  const { build, hair, outfit, colors } = LOOK_SIZES;
  const cuts = Array.from({ length: build * hair * outfit }, (_, i) => i);
  if (count > cuts.length) throw new Error(`서로 다른 재단은 ${cuts.length}벌뿐이다`);
  return Array.from({ length: count }, () => {
    const [cut = 0] = cuts.splice(Math.floor(rng() * cuts.length), 1);
    return {
      build: cut % build,
      hair: Math.floor(cut / build) % hair,
      outfit: Math.floor(cut / build / hair),
      colors: colors.map((n) => Math.floor(rng() * n)) as unknown as Look['colors'],
    };
  });
}

/** 제 길을 오가는 사람들. 자리는 시각만으로 정해진다. 서버가 붙기 전의 성능 시험용이다 */
export class Crowd {
  readonly people: readonly Person[];
  readonly ready: Promise<unknown>;
  readonly #walkers: readonly Walker[];

  constructor(bank: LookBank, looks: readonly Look[], ground: Ground, seed: number) {
    const rng = createRng(seed);
    const { left, right, back, front } = ground.bounds;
    const dressed = looks.map((look) => bank.wear(look));
    this.ready = Promise.all(dressed.map(({ ready }) => ready));
    this.#walkers = dressed.map(({ worn }, i): Walker => {
      for (let tries = 0; tries < 500; tries++) {
        const x = left + rng() * (right - left);
        const z = back + rng() * (front - back);
        let length = 0;
        while (length < LONG && free(ground, x + length, z)) length += 0.05;
        length -= 0.05;
        if (length < SHORT) continue;
        const clip = (['walk', 'walk', 'run', 'idle'] as const)[i % 4] ?? 'walk';
        const person: Person = { worn, x, y: 0, z, heading: Math.PI / 2, clip, phase: 0 };
        return { person, left: x, length, clip, late: rng() * 20 };
      }
      throw new Error('사람이 설 자리가 없다');
    });
    this.people = this.#walkers.map(({ person }) => person);
  }

  update(t: number): void {
    for (const { person, left, length, clip, late } of this.#walkers) {
      const gone = (t + late) * SPEED[clip];
      const lap = gone % (length * 2);
      person.x = left + (lap < length ? lap : length * 2 - lap);
      if (clip === 'idle') person.phase = (t + late) / 3.6;
      else {
        person.heading = lap < length ? 0 : Math.PI;
        person.phase = (gone * TEXELS_PER_METER) / CLIPS[clip].cycle;
      }
    }
  }
}
