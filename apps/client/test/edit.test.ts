import type { Holdings, ItemReply, Piece } from '@caravan/shared';
import { CAMPER, FIRST_HOME, floorplan, layoutCode, lifted, moved, ROOM, trouble } from '@caravan/shared';
import { signal } from '@preact/signals';
import { expect, test, vi } from 'vitest';
import { computeLens } from '../src/engine/lens.ts';
import type { ZoneLink } from '../src/net/zone.ts';
import { gripOf, under } from '../src/ui/edit.tsx';
import { EditModel } from '../src/ui/editModel.ts';

type Holding = Holdings['bag'];
const add = (held: Holding, item: string, by: number): Holding => {
  const qty = (held.find((one) => one.item === item)?.qty ?? 0) + by;
  return [...held.filter((one) => one.item !== item), ...(qty ? [{ item, qty }] : [])];
};

/** 실제 서버와 같은 규칙: 번호가 같으면 한 번만, 배치는 `trouble`로. 답과 부탁을 잃을 수 있다 */
class Server {
  layout: Piece[] = FIRST_HOME.map((seat, i) => ({ id: i + 1, ...seat }));
  held: Holdings = { bag: [], storage: [{ item: 'lamp', qty: 2 }] };
  /** 차례로 꺼내 쓴다. lose: 하고도 답을 잃는다, drop: 듣지 못한다 */
  fate: ('lose' | 'drop' | 'fast')[] = [];
  asked = 0;
  #next = 100;
  readonly #done = new Set<string>();

  async #run(opId: string | undefined, work: () => ItemReply | undefined): Promise<ItemReply> {
    this.asked++;
    await new Promise((done) => setTimeout(done, 2));
    const fate = this.fate.shift();
    if (fate === 'drop') throw new Error('끊겼다');
    if (fate === 'fast') return { ok: false, reason: 'fast' };
    if (!opId || !this.#done.has(opId)) {
      const no = work();
      if (no) return no;
      if (opId) this.#done.add(opId);
    }
    if (fate === 'lose') throw new Error('답을 잃었다');
    return { ok: true, ...this.held };
  }

  place: ZoneLink['place'] = ({ opId, item, from, column, row, turn }) =>
    this.#run(opId, () => {
      const seat = { id: this.#next, kind: item as Piece['kind'], column, row, turn };
      if (!this.held[from].some((one) => one.item === item)) return { ok: false, reason: 'short' };
      const reason = trouble([...this.layout, seat]);
      if (reason) return { ok: false, reason };
      this.#next++;
      this.layout = [...this.layout, seat];
      this.held = { ...this.held, [from]: add(this.held[from], item, -1) };
      return undefined;
    });

  move = ({ id, ...to }: { id: number; column: number; row: number; turn: 0 | 1 | 2 | 3 }) =>
    this.#run(undefined, () => {
      const next = moved(this.layout, id, to);
      const reason = next ? trouble(next) : 'bad';
      if (!next || reason) return { ok: false, reason: reason ?? 'bad' };
      this.layout = next;
      return undefined;
    });

  remove = ({ opId, id }: { opId: string; id: number }) =>
    this.#run(opId, () => {
      const gone = lifted(this.layout, id);
      if (!gone.length) return { ok: false, reason: 'bad' };
      this.layout = this.layout.filter((piece) => !gone.includes(piece));
      for (const { kind } of gone) this.held = { ...this.held, storage: add(this.held.storage, kind, 1) };
      return undefined;
    });

  /** 가진 것과 놓은 것을 합친 수 */
  total(): Record<string, number> {
    const all: Record<string, number> = {};
    for (const { kind } of this.layout) all[kind] = (all[kind] ?? 0) + 1;
    for (const { item, qty } of [...this.held.bag, ...this.held.storage]) all[item] = (all[item] ?? 0) + qty;
    return all;
  }
}

const ME = { x: 0.7, z: -0.75 };
function opened(patience?: number) {
  const server = new Server();
  const held = signal<Holdings>(server.held);
  const bag = {
    held,
    take: (next: Holdings) => {
      held.value = { bag: next.bag, storage: next.storage };
    },
    refresh: async () => {
      held.value = server.held;
    },
  };
  const model = new EditModel(() => server, bag, patience);
  let people = [ME];
  const frame = () => model.update(layoutCode(server.layout), people);
  frame();
  model.toggle(true);
  const idOf = (kind: string) => server.layout.find((piece) => piece.kind === kind)?.id ?? 0;
  /** 화면이 도는 동안 기다린다 */
  const settled = () =>
    vi.waitFor(
      () => {
        frame();
        expect(model.busy.value).toBe(false);
      },
      { timeout: 6000, interval: 5 },
    );
  return {
    server,
    model,
    frame,
    idOf,
    settled,
    stand: (...next: (typeof ME)[]) => {
      people = next;
    },
  };
}
const at = (server: Server, id: number) => {
  const { column, row, turn = 0 } = server.layout.find((piece) => piece.id === id) ?? {};
  return [column, row, turn];
};

test('화살표로 고르고, 들고, 옮기고, 돌려 놓는다', async () => {
  const { server, model, idOf, settled } = opened();
  const chest = idOf('chest');
  model.aim.value = chest;
  model.lift();
  model.step([1, 0]);
  model.step([0, 1]);
  expect(model.held.value).toMatchObject({ id: chest, column: 10, row: 5 });
  // 놓기 전에는 서버가 모른다
  expect(at(server, chest)).toEqual([9, 4, 0]);
  expect(model.preview.value).toMatchObject({ tone: 'fine' });
  void model.drop();
  // 답을 기다리지 않고 놓인 모습을 보인다
  expect(model.preview.value?.layout.find(({ id }) => id === chest)).toMatchObject({ column: 10, row: 5 });
  await settled();
  expect(at(server, chest)).toEqual([10, 5, 0]);
  expect(model.aim.value).toBe(chest);
});

test('화살표만으로 모든 가구를 가리킬 수 있다', () => {
  const { model } = opened();
  model.step([1, 0]);
  expect(model.aim.value).toBeDefined();
  const [seen, queue] = [new Set([model.aim.value]), [model.aim.value]];
  for (const from of queue)
    for (const way of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      model.aim.value = from;
      model.step(way);
      if (seen.has(model.aim.value)) continue;
      seen.add(model.aim.value);
      queue.push(model.aim.value);
    }
  expect(seen.size).toBe(FIRST_HOME.length);
});

test('어디로 몇 번을 눌러도 방을 벗어나지 않고, 네 번 돌리면 제자리다', () => {
  const { model, idOf } = opened();
  for (const kind of ['bed', 'chest', 'table', 'lamp']) {
    model.lift(idOf(kind));
    model.step([1, 0]);
    const { column, row } = model.held.value ?? {};
    const before = [column, row];
    if (kind !== 'bed') {
      for (let i = 0; i < 4; i++) model.turn();
      expect([model.held.value?.column, model.held.value?.row, model.held.value?.turn], kind).toEqual([
        ...before,
        0,
      ]);
    }
    for (const way of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      for (let i = 0; i < 40; i++) model.step(way);
      expect(model.held.value).toBeDefined();
    }
    expect([model.held.value?.column, model.held.value?.row], kind).toEqual([0, 0]);
    model.cancel();
  }
});

test('놓지 못하는 까닭을 미리 알려 주고, 서버에 부탁하지 않는다', async () => {
  const { server, model, idOf, frame, stand } = opened();
  // 냉장고 자리에 겹친다
  model.lift(idOf('chest'));
  model.seek(({ left, back }) => Math.hypot(left - 162, back));
  expect(model.wrong.value).toBe('room');
  expect(model.preview.value?.tone).toBe('wrong');
  await model.drop();
  expect(model.note.value).toContain('놓을 수 없어요');
  expect(model.held.value).toBeDefined();
  // 문 앞을 막는다
  const door = floorplan([], 0).door.x * 32 + CAMPER.size[0] / 2;
  model.seek(({ left, right, front }) => Math.hypot((left + right) / 2 - door, front - 80));
  expect(model.wrong.value).toBe('path');
  model.cancel();
  // 사람이 선 자리
  stand(ME, { x: -0.6, z: -1.2 });
  model.lift(idOf('chest'));
  model.seek(({ left, right, back, front }) =>
    Math.hypot((left + right) / 2 - CAMPER.size[0] / 2 + 0.6 * 32, (back + front) / 2 - 98 + 1.2 * 32),
  );
  frame();
  expect(model.wrong.value).toBe('person');
  expect(server.asked).toBe(0);
});

test('소품은 받쳐 주는 가구 위로만 옮겨 다니고, 받친 것을 들면 함께 들린다', async () => {
  const { server, model, idOf, settled } = opened();
  const globe = idOf('globe');
  model.lift(globe);
  const tops = new Set<string>();
  for (const way of [
    [1, 0],
    [1, 0],
    [1, 0],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const) {
    model.step(way);
    const { layout = [] } = model.preview.value ?? {};
    expect(model.wrong.value === 'path').toBe(false);
    const { column = 0, row = 0 } = model.held.value ?? {};
    const base = layout.find((p) => p.id !== globe && lifted(layout, p.id).some(({ id }) => id === globe));
    expect(base, `${column},${row}`).toBeDefined();
    tops.add(base?.kind ?? '');
  }
  expect(tops.size).toBeGreaterThan(1);
  model.cancel();
  model.lift(idOf('shelf'));
  expect(model.preview.value?.marked.map(({ kind }) => kind)).toEqual(['shelf', 'globe']);
  await model.stow();
  await settled();
  expect(server.layout.some(({ kind }) => kind === 'globe' || kind === 'shelf')).toBe(false);
  expect(model.stock.value.map(({ item }) => item)).toEqual(['globe', 'lamp', 'shelf']);
});

test('창고에서 꺼내면 놓을 수 있는 자리에서 들고, 그만두면 아무것도 바뀌지 않는다', async () => {
  const { server, model, settled, stand, frame } = opened();
  const total = server.total();
  // 내가 선 자리는 피한다
  stand({ x: -0.6, z: -1.2 });
  frame();
  model.take('lamp');
  expect(model.held.value).toMatchObject({ id: 0, kind: 'lamp', from: 'storage' });
  const middle = ((model.held.value?.column ?? 0) * 8 + ROOM.x + 4 - CAMPER.size[0] / 2) / 32;
  expect(Math.abs(middle + 0.6)).toBeGreaterThan(0.5);
  frame();
  expect(model.wrong.value).toBeUndefined();
  // 든 것은 창고에서 뺀 수로 보인다
  expect(model.stock.value[0]?.qty).toBe(1);
  model.cancel();
  expect(server.asked).toBe(0);
  model.take('lamp');
  await model.stow();
  expect(server.asked).toBe(0);
  model.take('lamp');
  void model.drop();
  await settled();
  expect(server.layout.filter(({ kind }) => kind === 'lamp')).toHaveLength(2);
  expect(model.stock.value).toEqual([{ item: 'lamp', qty: 1, from: 'storage' }]);
  expect(server.total()).toEqual(total);
});

test('부탁이나 답을 잃어도 가구가 늘거나 사라지지 않는다', async () => {
  const { server, model, idOf, settled } = opened();
  const total = server.total();
  server.fate = ['lose', 'drop', 'fast'];
  model.take('lamp');
  void model.drop();
  // 기다리는 동안 또 눌러도 하나다
  void model.drop();
  model.lift(idOf('chest'));
  expect(model.held.value).toBeUndefined();
  await settled();
  expect(server.asked).toBe(4);
  expect(server.layout.filter(({ kind }) => kind === 'lamp')).toHaveLength(2);
  expect(server.total()).toEqual(total);

  server.fate = ['lose'];
  model.lift(idOf('table'));
  await Promise.all([model.stow(), model.stow(), settled()]);
  expect(server.layout.some(({ kind }) => kind === 'tea' || kind === 'table')).toBe(false);
  expect(server.total()).toEqual(total);
}, 15000);

test('끝내 닿지 않거나 서버가 거절하면 제자리로 돌아가고 까닭을 알린다', async () => {
  const { server, model, idOf, settled } = opened(1);
  const before = server.layout;
  server.fate = ['drop'];
  model.lift(idOf('chest'));
  model.step([1, 0]);
  void model.drop();
  await settled();
  expect(model.note.value).toContain('서버에 닿지 않아');
  expect(model.layout.value).toEqual(before.map((piece) => ({ turn: 0, ...piece })));
  // 그사이 창고가 비었다
  server.held = { bag: [], storage: [] };
  model.take('lamp');
  void model.drop();
  await settled();
  expect(model.note.value).toContain('남아 있지 않아요');
  expect(model.stock.value).toEqual([]);
});

test('차를 나서거나 끊기면 닫히고, 다른 곳에서는 열리지 않는다', () => {
  const { model } = opened();
  model.lift(1);
  model.update('', []);
  expect([model.on.value, model.held.value, model.preview.value]).toEqual([false, undefined, undefined]);
  model.toggle(true);
  expect(model.on.value).toBe(false);
});

test('화면에서 가리킨 가구를 찾는다: 앞의 것, 위에 놓인 것이 먼저다', () => {
  const { model } = opened();
  const lens = computeLens(1920, 1080, { x: 3, y: 1.4, z: -1 }, 1, 15);
  const layout = model.layout.value;
  const spot = (kind: string) => {
    const piece = layout.find((one) => one.kind === kind);
    if (!piece) throw new Error(kind);
    let found: readonly [number, number] | undefined;
    model.lift(piece.id);
    model.seek((space) => {
      const here = space.left === 10 + piece.column * 8 && space.back === piece.row * 8;
      if (here) found = gripOf(lens, 3, space);
      return here ? 0 : 1;
    });
    model.cancel();
    return found ?? ([0, 0] as const);
  };
  for (const kind of ['bed', 'fridge', 'lamp', 'table', 'chest', 'globe', 'radio', 'tea'])
    expect(under(spot(kind), layout, lens, 3)?.kind, kind).toBe(kind);
  expect(under([5, 5], layout, lens, 3)).toBeUndefined();
});
