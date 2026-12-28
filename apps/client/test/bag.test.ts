import type { Holdings, ItemReply } from '@caravan/shared';
import { expect, test, vi } from 'vitest';
import type { Move } from '../src/ui/bagModel.ts';
import { BagModel, moved } from '../src/ui/bagModel.ts';

/** 번호가 같은 부탁은 한 번만 하는 서버. 답을 잃어버릴 수 있다 */
class Server {
  held: Holdings;
  readonly asked: string[] = [];
  readonly #done = new Set<string>();
  /** 차례로 꺼내 쓴다. lose: 하고도 답을 잃는다, drop: 듣지 못한다 */
  fate: ('lose' | 'drop' | 'fast')[] = [];

  constructor(held: Holdings) {
    this.held = held;
  }

  items = async (): Promise<ItemReply> => ({ ok: true, ...this.held });

  stow = async (move: Move): Promise<ItemReply> => {
    this.asked.push(move.opId);
    await new Promise((done) => setTimeout(done, 5));
    const fate = this.fate.shift();
    if (fate === 'drop') throw new Error('끊겼다');
    if (fate === 'fast') return { ok: false, reason: 'fast' };
    if (!this.#done.has(move.opId)) {
      const from = move.to === 'bag' ? this.held.storage : this.held.bag;
      if ((from.find(({ item }) => item === move.item)?.qty ?? 0) < move.qty)
        return { ok: false, reason: 'short' };
      this.held = moved(this.held, move);
      this.#done.add(move.opId);
    }
    if (fate === 'lose') throw new Error('답을 잃었다');
    return { ok: true, ...this.held };
  };
}

const lamps = (bag: number, storage: number): Holdings => {
  const of = (qty: number) => (qty ? [{ item: 'lamp', qty }] : []);
  return { bag: of(bag), storage: of(storage) };
};
const opened = async (held: Holdings, patience?: number) => {
  const server = new Server(held);
  const model = new BagModel(() => server, patience);
  model.toggle(true);
  await vi.waitFor(() => expect(model.known.value).toBe(true));
  return { server, model };
};

test('누르면 답을 기다리지 않고 옮겨 보이고, 잇달아 눌러도 누른 만큼 옮겨진다', async () => {
  const { server, model } = await opened(lamps(5, 0));
  for (let i = 0; i < 3; i++) model.move('lamp', 'storage', false);
  expect(model.held.value).toEqual(lamps(2, 3));
  expect(server.held).toEqual(lamps(5, 0));
  await vi.waitFor(() => expect(server.held).toEqual(lamps(2, 3)));
  model.move('lamp', 'bag', true);
  await vi.waitFor(() => expect(server.held).toEqual(lamps(5, 0)));
  expect(model.held.value).toEqual(lamps(5, 0));
  // 없는 것은 부탁하지 않는다
  model.move('lamp', 'bag', false);
  model.move('bed', 'storage', false);
  expect(new Set(server.asked).size).toBe(4);
});

test('답을 잃거나 끊기거나 너무 빨라도 같은 번호로 다시 부탁해 한 번만 옮겨진다', async () => {
  const { server, model } = await opened(lamps(5, 0));
  server.fate = ['lose', 'drop', 'fast'];
  model.move('lamp', 'storage', false);
  await vi.waitFor(() => expect(server.asked).toHaveLength(4), 5000);
  expect(new Set(server.asked).size).toBe(1);
  await vi.waitFor(() => expect(server.held).toEqual(lamps(4, 1)));
  expect(model.held.value).toEqual(lamps(4, 1));
  expect(model.note.value).toBe('');
});

test('거절되면 뒤의 것도 거두고 서버의 것을 보인다', async () => {
  const { server, model } = await opened(lamps(5, 0));
  server.held = lamps(1, 0);
  model.move('lamp', 'storage', true);
  model.move('lamp', 'bag', false);
  await vi.waitFor(() => expect(model.held.value).toEqual(lamps(1, 0)));
  expect(model.note.value).toContain('남아 있지');
  expect(server.asked).toHaveLength(1);
});

test('끝내 닿지 않으면 그만두고 알린다', async () => {
  const { server, model } = await opened(lamps(1, 0), 100);
  server.fate = Array(9).fill('drop');
  model.move('lamp', 'storage', false);
  await vi.waitFor(() => expect(model.note.value).toContain('닿지 않아'), 3000);
  expect(model.held.value).toEqual(lamps(1, 0));
});
