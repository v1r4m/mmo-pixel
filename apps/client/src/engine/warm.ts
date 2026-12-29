import type { Object3D, WebGPURenderer } from 'three/webgpu';

/**
 * three 0.188이 파이프라인을 만들고 찾는 곳. 밖으로 내놓지 않은 것이라 판을 올릴 때 다시 확인한다.
 * `compileAsync`는 화면을 덮는 판(안개, 심도, 블룸)을 빠뜨려 쓰지 않는다
 */
interface Pipelines {
  updateForRender(object: object): void;
  /** promises를 주면 기다리지 않고 뒤에서 만든다. 다 되기 전의 물건은 그리지 않고 넘어간다 */
  getForRender(object: object, promises?: Promise<unknown>[]): unknown;
}
interface Inner {
  _pipelines?: Pipelines;
  /** 물건 하나를 그리는 일. 거울과 그림자를 그리는 동안에도 이것을 부른다 */
  _renderObjectDirect?: (...args: unknown[]) => void;
}

/** 한 번에 이만큼만 셰이더의 글을 짓고 화면에 틈을 준다, ms */
const BUDGET = 150;
/** 이보다 짧으면 이미 지어 둔 것이다, ms */
const BUILT = 3;
/** 이만큼 거듭 그려도 끝나지 않으면 남은 것은 보일 때 만든다 */
const ROUNDS = 300;

/**
 * 셰이더를 뒤에서 만들어 둔다. 처음 그리는 순간에 만들면 Chrome이 통째로 멈춘다.
 * draw는 앞으로 보일 화면을 모두 한 번씩 그린다. progress는 0..1
 */
export async function warm(
  renderer: WebGPURenderer,
  scene: Object3D,
  draw: () => void,
  progress: (done: number) => void,
): Promise<void> {
  const inner = renderer as unknown as Inner;
  const { _pipelines: pipelines, _renderObjectDirect: handle } = inner;
  if (!pipelines?.getForRender || !handle) throw new Error('three의 속이 바뀌었다');
  const waiting: Promise<unknown>[] = [];
  let done = 0;
  let spent = 0;
  let skipped = false;
  // 화면 밖의 것도 만들어 둔다. 걷다가 처음 보일 때 멈칫하지 않는다
  const culled: Object3D[] = [];
  scene.traverse((o) => {
    if (!o.frustumCulled) return;
    culled.push(o);
    o.frustumCulled = false;
  });
  pipelines.updateForRender = (object) => {
    const known = waiting.length;
    pipelines.getForRender(object, waiting);
    for (const one of waiting.slice(known)) void one.then(() => progress(++done / waiting.length));
  };
  inner._renderObjectDirect = (...args) => {
    if (spent > BUDGET) {
      skipped = true;
      return;
    }
    const [before, began] = [spent, performance.now()];
    handle.apply(renderer, args);
    // 안에서 거울이나 그림자를 그렸으면 그 몫은 이미 셌다
    const own = performance.now() - began - (spent - before);
    if (own > BUILT) spent += own;
  };
  try {
    for (let round = 0; round < ROUNDS; round++) {
      const known = waiting.length;
      [spent, skipped] = [0, false];
      draw();
      if (skipped) await new Promise((resolve) => setTimeout(resolve));
      else if (waiting.length === known) return;
      else await Promise.all(waiting);
    }
  } finally {
    // 덮어쓴 것을 지우면 원래의 것이 드러난다
    Reflect.deleteProperty(inner, '_renderObjectDirect');
    Reflect.deleteProperty(pipelines, 'updateForRender');
    for (const o of culled) o.frustumCulled = true;
  }
}
