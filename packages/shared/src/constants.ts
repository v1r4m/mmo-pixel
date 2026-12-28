/** 모든 표면에 적용하는 텍셀 밀도 (docs/design/02-art-bible.md §2) */
export const TEXELS_PER_METER = 32;

/** 서버 시뮬레이션과 상태 전송 주기, Hz (docs/design/03-architecture.md §5.3) */
export const TICK_RATE = 20;

/** 지역 한 채널에 함께 있는 사람의 수 */
export const CHANNEL_SIZE = 40;
/** 그 가운데 일행을 따라오는 사람에게만 주는 자리 */
export const SPARE_SEATS = 4;

/** 끊긴 사람의 자리를 비워 두는 시간, 초. 화면도 이만큼 다시 이으려 한다 */
export const HOLD = 30;
/** 같은 사람이 다른 곳에서 들어와 끊을 때의 WebSocket 닫기 번호. 다시 이으면 서로 밀어내므로 잇지 않는다 */
export const TAKEN = 4409;
