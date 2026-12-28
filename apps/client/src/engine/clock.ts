import { uniform } from 'three/tsl';

/**
 * 화면의 모든 움직임이 읽는 시계, 초. 캡처할 때 멈출 수 있어야 하므로 TSL의 `time`은 쓰지 않는다.
 * 셰이더에서는 `clock`, 스크립트에서는 Stage.update가 받는 값을 쓴다.
 */
export const clock = uniform(0);
