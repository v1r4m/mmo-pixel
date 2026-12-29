/** 콘텐츠가 01 §2의 규칙을 어기지 않는지 본다. 찾은 잘못을 모두 적어 돌려주고, 없으면 비어 있다 */
import { FURNITURE } from '@caravan/shared';
import type { Content } from './schema.ts';
import { content as format } from './schema.ts';

/** 숙제를 만드는 이름. 필드 이름을 낱말로 나누어 본다 */
const HOMEWORK: readonly (readonly [why: string, words: RegExp])[] = [
  ['일일·주간 과제', /^(dail(y|ies)|weekly|monthly|quests?|attendance|streaks?|checkin)$/],
  ['행동력과 횟수 제한', /^(stamina|energy|fatigue|attempts|tickets?|quota)$/],
  ['기간 한정', /^(expir\w*|deadline|seasonal|seasons?|limited|until|event)$/],
  ['시들기와 유지비', /^(durability|wear|wilt\w*|wither\w*|decay\w*|spoil\w*|hunger|fuel|upkeep|rent)$/],
  ['점수와 성장 강요', /^(xp|exp|mastery|proficiency|rank\w*|leaderboard|gearscore|rarity|enhance\w*)$/],
];

/** `expiresAt`과 `daily_limit`을 낱말로 나눈다 */
const words = (key: string): string[] =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);

/** 숙제를 만드는 필드. 깊이 들어 있어도 찾는다 */
export function homework(value: unknown, path = ''): string[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    const at = path ? `${path}.${key}` : key;
    const why = HOMEWORK.find(([, banned]) => words(key).some((word) => banned.test(word)))?.[0];
    return [...(why ? [`${at}: 숙제가 되는 필드 (${why})`] : []), ...homework(inner, at)];
  });
}

export function flaws(all: unknown): string[] {
  const parsed = format.safeParse(all);
  const wrong = homework(all);
  if (!parsed.success)
    return [...wrong, ...parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`)];
  return [...wrong, ...names(parsed.data), ...unknown(parsed.data), ...oneSided(parsed.data)];
}

/** 이름이 겹치거나, 저장할 때 가구와 헷갈릴 열쇠 */
function names({ materials }: Content): string[] {
  const seen = new Set<string>();
  return Object.entries(materials).flatMap(([id, { name }]) => {
    const twice = seen.has(name);
    seen.add(name);
    return [
      ...(twice ? [`materials.${id}: 이름이 겹친다 (${name})`] : []),
      ...(Object.hasOwn(FURNITURE, id) ? [`materials.${id}: 같은 열쇠의 가구가 있다`] : []),
    ];
  });
}

/** 없는 재료를 가리키는 곳 */
function unknown({ materials, gathers, foes, crafts }: Content): string[] {
  const uses: readonly (readonly [path: string, ids: object])[] = [
    ...Object.entries(gathers).map(([kind, { finds }]) => [`gathers.${kind}`, finds] as const),
    ...Object.entries(foes).map(([kind, { drops }]) => [`foes.${kind}`, drops] as const),
    ...Object.entries(crafts).map(([kind, needs]) => [`crafts.${kind}`, needs] as const),
  ];
  return uses.flatMap(([path, ids]) =>
    Object.keys(ids)
      .filter((id) => !Object.hasOwn(materials, id))
      .map((id) => `${path}: 없는 재료 (${id})`),
  );
}

/** 모든 재료를 얻을 수 있고, 가구의 재료는 생활만 해도 싸움만 해도 얻는다 */
function oneSided({ materials, gathers, foes, crafts }: Content): string[] {
  const life = new Set(Object.values(gathers).flatMap(({ finds }) => Object.keys(finds)));
  const fight = new Set(Object.values(foes).flatMap(({ drops }) => Object.keys(drops)));
  const furnishing = new Set(Object.values(crafts).flatMap((needs) => Object.keys(needs)));
  return Object.keys(materials).flatMap((id) => {
    if (!life.has(id) && !fight.has(id)) return [`materials.${id}: 얻을 곳이 없다`];
    if (!furnishing.has(id)) return [];
    return [
      ...(life.has(id) ? [] : [`materials.${id}: 가구 재료인데 생활로 얻을 수 없다`]),
      ...(fight.has(id) ? [] : [`materials.${id}: 가구 재료인데 싸움으로 얻을 수 없다`]),
    ];
  });
}
