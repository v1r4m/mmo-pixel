export interface Tag {
  /** 아래 가운데, 물리 픽셀 */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** 이만큼까지는 위로 밀려도 된다 */
  readonly rise: number;
}

/**
 * 겹치는 것을 위로 밀어 올린다. 앞에 준 것이 제자리를 갖는다.
 * rise보다 더 밀리면 누구의 것인지 알 수 없으므로 감춘다. 고친 y를, 감출 것은 null을 돌려준다
 */
export function stack(tags: readonly Tag[]): (number | null)[] {
  const placed: Tag[] = [];
  return tags.map((tag) => {
    let y = tag.y;
    // 아래에서 위로 훑으므로 한 번이면 된다
    for (const other of [...placed].sort((a, b) => b.y - a.y))
      if (Math.abs(other.x - tag.x) * 2 < other.w + tag.w && y > other.y - other.h && y - tag.h < other.y)
        y = other.y - other.h;
    if (tag.y - y > tag.rise) return null;
    placed.push({ ...tag, y });
    return y;
  });
}
