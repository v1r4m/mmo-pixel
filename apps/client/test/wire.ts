import type { AddressInfo, Socket } from 'node:net';
import { connect, createServer } from 'node:net';
import { createRng } from '@caravan/shared';

export interface Wire {
  readonly url: string;
  /** 지금까지 서버가 보낸 양 */
  received(): number;
  close(): Promise<void>;
}

/**
 * 서버와의 사이에 놓는 나쁜 회선. delay는 한쪽 길의 지연(ms)이다.
 * WebSocket은 TCP라 잃은 조각이 사라지지 않고 다시 보내질 때까지 뒤의 것까지 함께 늦는다.
 * loss의 확률로 resend만큼 늦추고 순서를 지켜, 그 모습을 흉내 낸다
 */
export async function badWire(
  port: number,
  { delay, loss, resend = 300, seed }: { delay: number; loss: number; resend?: number; seed: number },
): Promise<Wire> {
  const rng = createRng(seed);
  const open = new Set<Socket>();
  let received = 0;
  const carry = (from: Socket, to: Socket): void => {
    // 타이머를 조각마다 걸면 같은 때에 풀리는 것들의 순서가 뒤바뀐다. 한 줄로 세워 앞에서부터 내보낸다
    const line: { at: number; act: () => void }[] = [];
    const flush = (): void => {
      const now = performance.now();
      while (line[0] && line[0].at <= now) line.shift()?.act();
      if (line[0]) setTimeout(flush, line[0].at - now);
    };
    const later = (act: () => void, late: number): void => {
      const at = Math.max(line.at(-1)?.at ?? 0, performance.now() + delay + late);
      line.push({ at, act });
      if (line.length === 1) setTimeout(flush, at - performance.now());
    };
    from.on('data', (chunk) => later(() => to.write(chunk), rng() < loss ? resend : 0));
    from.on('end', () => later(() => to.end(), 0));
    from.on('error', () => to.destroy());
    from.on('close', () => {
      open.delete(from);
    });
  };
  const server = createServer((near) => {
    const far = connect(port, '127.0.0.1');
    for (const socket of [near, far]) {
      socket.setNoDelay(true);
      open.add(socket);
    }
    far.on('data', (chunk: Buffer) => {
      received += chunk.length;
    });
    carry(near, far);
    carry(far, near);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    received: () => received,
    close() {
      for (const socket of open) socket.destroy();
      return new Promise((done) => server.close(() => done()));
    },
  };
}
