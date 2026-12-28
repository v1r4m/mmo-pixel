import type { ZoneId } from '@caravan/content';
import type { SeatTicket } from '@caravan/shared';
import type { Shelf } from './account.ts';
import { openAccount, setAside } from './account.ts';
import type { ZoneLink } from './zone.ts';
import { enterZone } from './zone.ts';

/** 이 기기의 계정으로 지역에 들어간다. 계정이 없거나 서버가 모르면 새로 받는다. seat는 서버가 잡아 준 자리 */
export async function joinZone(
  url: string,
  zone: ZoneId,
  shelf: Shelf,
  seat?: SeatTicket,
): Promise<ZoneLink> {
  const enter = async (): Promise<ZoneLink> =>
    enterZone({ url, zone, seat, token: (await openAccount(url, shelf)).token });
  try {
    return await enter();
  } catch (error) {
    if (!(error instanceof Error && error.message === 'unknown')) throw error;
    setAside(shelf);
    return enter();
  }
}

/** ms 안에 들어가지 못하면 포기한다. 그 뒤에 이어지면 조용히 나온다 */
export async function within(ms: number, joining: Promise<ZoneLink>): Promise<ZoneLink> {
  let late = false;
  const timer = new Promise<never>((_, fail) =>
    setTimeout(() => {
      late = true;
      fail(new Error(`${ms}ms 안에 이어지지 않았다`));
    }, ms),
  );
  void joining.then(
    (link) => {
      if (late) void link.leave();
    },
    () => {},
  );
  return Promise.race([joining, timer]);
}
