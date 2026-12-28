import type { Mate } from '@caravan/shared';
import { INVITE } from '@caravan/shared';
import { expect, test, vi } from 'vitest';
import { PartyModel } from '../src/ui/partyModel.ts';

const mate = (name: string, where: Mate['where'] = 'here'): Mate => ({ where, id: name, name });
const made = () => {
  const link = {
    answer: vi.fn(async () => ({ ok: true }) as const),
    part: vi.fn(async () => ({ ok: true }) as const),
  };
  return { link, model: new PartyModel(() => link, follow) };
};
const follow = vi.fn(async (name: string) =>
  name === '가' ? ({ ok: true } as const) : ({ ok: false, reason: 'full' } as const),
);
const texts = (model: PartyModel) => model.rows.value.map(({ name, text }) => `${name}|${text}`);

test('함께하고 떠나는 것을 알린다. 쉬거나 돌아오는 것은 알리지 않는다', () => {
  const { model } = made();
  const both = [mate('가'), mate('나')];
  model.update(both, 0);
  model.update([mate('가', 'off'), mate('나')], 1);
  expect(texts(model)).toEqual(['|가님과 함께 다녀요', '|나님과 함께 다녀요']);
  model.update([mate('나')], 2);
  model.update([], 3);
  expect(texts(model).slice(2)).toEqual(['|가님이 일행을 떠났어요', '|일행이 흩어졌어요']);
  model.update(model.mates.value, 60_000);
  expect(texts(model)).toEqual([]);
});

test('부름은 1분 동안 하나씩 뜨고, 답하면 사라진다', async () => {
  const { link, model } = made();
  model.invited({ from: 'a', name: '가' }, 0);
  model.invited({ from: 'b', name: '나' }, 10);
  model.invited({ from: 'a2', name: '가' }, 20);
  expect(model.invites.value.map(({ from }) => from)).toEqual(['b', 'a2']);
  await model.answer('b', false, 30);
  expect(link.answer).toHaveBeenCalledWith('b', false);
  model.update(model.mates.value, 20 + INVITE);
  expect(model.invites.value).toEqual([]);
});

test('들어가지 못하면 까닭을 알린다', async () => {
  const link = {
    answer: async () => ({ ok: false, reason: 'full' }) as const,
    part: async () => Promise.reject(),
  };
  const model = new PartyModel(() => link, follow);
  await model.answer('a', true, 0);
  await model.part(0);
  expect(texts(model)).toEqual(['|그 일행은 자리가 없어요', '|지금은 할 수 없어요']);
});

test('다른 채널의 일행에게 가고, 꽉 찼으면 알린다', async () => {
  const { model } = made();
  await Promise.all([model.go('가'), model.go('가')]);
  await model.go('나');
  expect(follow.mock.calls).toEqual([['가'], ['나']]);
  expect(texts(model)).toEqual([
    '|가님이 있는 채널로 옮겼어요',
    '|그 채널은 꽉 찼어요. 조금 뒤에 다시 해 주세요',
  ]);
});
