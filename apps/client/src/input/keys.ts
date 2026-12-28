import type { Steer } from '../entities/hero.ts';

/** 누르고 있는 이동 키. WASD나 화살표로 움직이고 Shift를 누르면 천천히 걷는다 */
export function watchKeys(): () => Steer {
  const held = new Set<string>();
  addEventListener('keydown', (e) => {
    if (!(e.target instanceof HTMLInputElement)) held.add(e.code);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  // 창을 떠난 동안 뗀 키는 알 수 없다
  addEventListener('blur', () => held.clear());
  // 글을 쓰기 시작하면 선다
  addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLInputElement) held.clear();
  });
  const on = (...codes: string[]): number => Number(codes.some((code) => held.has(code)));
  return () => ({
    x: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
    z: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'),
    slow: on('ShiftLeft', 'ShiftRight') > 0,
  });
}
