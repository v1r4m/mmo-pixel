/** 바닥 위의 네모, m */
export interface Block {
  readonly left: number;
  readonly right: number;
  readonly back: number;
  readonly front: number;
}

/** 볼록 다각형의 꼭짓점. 도는 방향은 상관없다 */
export type Polygon = readonly (readonly [x: number, z: number])[];

export interface Ground {
  /** 이 밖으로는 나가지 못한다 */
  readonly bounds: Block;
  readonly blocks: readonly Block[];
  /** 비스듬한 벽 */
  readonly walls?: readonly Polygon[];
}

/** 발이 차지하는 절반 크기. 인물은 판으로 서 있어 앞뒤로는 얇다 */
export const FOOT = { x: 0.2, z: 0.1 } as const;

/** 밀어낸 뒤 벽에 닿은 채로 남지 않게 두는 틈, m */
const GAP = 1e-6;

/** 발이 다각형에 들어갔으면 가장 짧게 빠져나오는 길, 아니면 null. 맞닿기만 한 것은 들어간 것이 아니다 */
function pushOut(wall: Polygon, x: number, z: number): readonly [x: number, z: number] | null {
  let shallow = Number.POSITIVE_INFINITY;
  let out: readonly [number, number] = [0, 0];
  /** 이 축에서 떨어져 있으면 true */
  const apart = (ax: number, az: number): boolean => {
    const at = x * ax + z * az;
    const reach = FOOT.x * Math.abs(ax) + FOOT.z * Math.abs(az);
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const [px, pz] of wall) {
      const p = px * ax + pz * az;
      low = Math.min(low, p);
      high = Math.max(high, p);
    }
    const [down, up] = [at + reach - low, high - (at - reach)];
    if (down <= 0 || up <= 0) return true;
    const depth = Math.min(down, up);
    if (depth < shallow) {
      shallow = depth;
      const push = (depth + GAP) * (down < up ? -1 : 1);
      out = [ax * push, az * push];
    }
    return false;
  };
  if (apart(1, 0) || apart(0, 1)) return null;
  for (let i = 0; i < wall.length; i++) {
    const [a, b] = [wall[i], wall[(i + 1) % wall.length]];
    if (!a || !b) continue;
    const [nx, nz] = [b[1] - a[1], a[0] - b[0]];
    const length = Math.sqrt(nx * nx + nz * nz);
    if (length > 0 && apart(nx / length, nz / length)) return null;
  }
  return out;
}

/** 발을 디딜 수 있는 자리인지. 수가 아닌 자리는 디딜 수 없다 */
export function free({ bounds, blocks, walls = [] }: Ground, x: number, z: number): boolean {
  const inside =
    x - FOOT.x >= bounds.left &&
    x + FOOT.x <= bounds.right &&
    z - FOOT.z >= bounds.back &&
    z + FOOT.z <= bounds.front;
  return (
    inside &&
    !blocks.some(
      (b) => x + FOOT.x > b.left && x - FOOT.x < b.right && z + FOOT.z > b.back && z - FOOT.z < b.front,
    ) &&
    !walls.some((wall) => pushOut(wall, x, z))
  );
}

/** 한 번에 이보다 멀리 옮기지 않는다. 발의 절반보다 짧아야 얇은 벽을 뛰어넘지 않는다 */
const STRIDE = 0.05;

/** 바라는 만큼 옮기되 벽에 막히면 벽을 따라 미끄러진다 */
export function slide(
  ground: Ground,
  from: { readonly x: number; readonly z: number },
  dx: number,
  dz: number,
): { x: number; z: number } {
  let { x, z } = from;
  const strides = Math.ceil(Math.sqrt(dx * dx + dz * dz) / STRIDE);
  for (let i = 0; i < strides; i++) {
    const [nx, nz] = [x + dx / strides, z + dz / strides];
    // 비스듬한 벽에서는 밀려난 자리로 간다. 두 벽 사이에 끼면 아래의 축별 이동에 맡긴다
    let [px, pz] = [nx, nz];
    for (const wall of ground.walls ?? []) {
      const out = pushOut(wall, px, pz);
      if (out) [px, pz] = [px + out[0], pz + out[1]];
    }
    if (free(ground, px, pz)) {
      [x, z] = [px, pz];
      continue;
    }
    if (free(ground, nx, z)) x = nx;
    if (free(ground, x, nz)) z = nz;
  }
  return { x, z };
}
