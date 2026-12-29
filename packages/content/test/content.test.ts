import { describe, expect, test } from 'vitest';
import * as everything from '../src/index.ts';
import { CRAFTS, FOES, GATHERS, MATERIAL_IDS, MATERIALS, ZONE_IDS } from '../src/index.ts';
import { flaws, homework } from '../src/validate.ts';

const real = { materials: MATERIALS, gathers: GATHERS, foes: FOES, crafts: CRAFTS };
/** 진짜 콘텐츠의 한 곳을 바꾼다 */
type Loose = { [K in keyof typeof real]: Record<string, Record<string, unknown>> };
function broken(change: (all: Loose) => void): string[] {
  const copy = JSON.parse(JSON.stringify(real)) as Loose;
  change(copy);
  return flaws(copy);
}
const without = (all: Record<string, Record<string, unknown>>, part: string, id: string): void => {
  for (const one of Object.values(all)) delete (one[part] as Record<string, number>)[id];
};

test('지금의 콘텐츠에는 잘못이 없다', () => {
  expect(flaws(real)).toEqual([]);
  expect(MATERIAL_IDS).toHaveLength(18);
});

test('지역과 땅과 아이템까지, 내보내는 모든 것에 숙제가 되는 필드가 없다', () => {
  expect(homework(everything)).toEqual([]);
});

test('첫 지역에서 줍기만 해도 모든 가구를 만들 수 있다', () => {
  const [first] = ZONE_IDS;
  const near = Object.values(GATHERS).filter(({ zones }) => (zones as readonly string[]).includes(first));
  const found = new Set(near.flatMap(({ finds }) => Object.keys(finds)));
  for (const needs of Object.values(CRAFTS))
    for (const id of Object.keys(needs)) expect(found, id).toContain(id);
});

describe('일부러 넣은 잘못을 잡는다', () => {
  test.each([
    'daily',
    'dailyLimit',
    'weekly_reward',
    'expiresAt',
    'stamina',
    'maxDurability',
    'seasonPass',
    'rankPoints',
  ])('숙제가 되는 필드: %s', (field) => {
    const found = broken(({ gathers }) => Object.assign(gathers.weeds ?? {}, { [field]: 1 }));
    expect(found.some((flaw) => flaw.startsWith(`gathers.weeds.${field}: 숙제`))).toBe(true);
    expect(homework({ zone: [{ deep: { [field]: 1 } }] })).toHaveLength(1);
  });

  test('비슷하지만 괜찮은 이름은 지나간다', () => {
    expect(homework({ parent: 1, rotation: 1, current: 1, expand: 1, eventually: 1, swear: 1 })).toEqual([]);
  });

  test('형식에 없는 필드', () => {
    expect(broken(({ foes }) => Object.assign(foes.drone ?? {}, { colour: 'red' })).join()).toContain(
      'foes.drone',
    );
  });

  test('싸움으로만, 생활로만 얻는 가구 재료', () => {
    expect(broken(({ gathers }) => without(gathers, 'finds', 'tube'))).toEqual([
      'materials.tube: 가구 재료인데 생활로 얻을 수 없다',
    ]);
    expect(broken(({ foes }) => without(foes, 'drops', 'tube'))).toEqual([
      'materials.tube: 가구 재료인데 싸움으로 얻을 수 없다',
    ]);
  });

  test('가구에 들지 않는 재료는 한쪽에서만 나와도 되지만, 아무 데서도 안 나오면 안 된다', () => {
    expect(broken(({ foes }) => without(foes, 'drops', 'mushroom'))).toEqual([]);
    const nowhere = broken(({ gathers, foes }) => {
      without(foes, 'drops', 'mushroom');
      without(gathers, 'finds', 'mushroom');
    });
    expect(nowhere).toEqual(['materials.mushroom: 얻을 곳이 없다']);
  });

  test('없는 재료, 겹친 이름, 가구와 같은 열쇠', () => {
    expect(broken(({ crafts }) => Object.assign(crafts.stool ?? {}, { gold: 1 }))).toEqual([
      'crafts.stool: 없는 재료 (gold)',
    ]);
    expect(broken(({ materials }) => Object.assign(materials.wire ?? {}, { name: '고철' }))).toEqual([
      'materials.wire: 이름이 겹친다 (고철)',
    ]);
    const clash = broken(({ materials, gathers }) => {
      materials.sofa = { name: '소파 조각' };
      Object.assign(gathers.crate?.finds ?? {}, { sofa: 1 });
    });
    expect(clash).toEqual(['materials.sofa: 같은 열쇠의 가구가 있다']);
  });

  test('만드는 법이 빠진 가구, 재료가 너무 많이 드는 가구, 갈 수 없는 지역', () => {
    expect(broken(({ crafts }) => delete crafts.sofa).join()).toContain('crafts.sofa');
    expect(broken(({ crafts }) => Object.assign(crafts.stool ?? {}, { plank: 7 })).join()).toContain(
      'crafts.stool',
    );
    expect(
      broken(({ crafts }) => {
        crafts.stool = { plank: 6, screws: 6, clay: 1 };
      }).join(),
    ).toContain('12개까지');
    expect(broken(({ gathers }) => Object.assign(gathers.weeds ?? {}, { zones: [] })).join()).toContain(
      'zones',
    );
  });
});
