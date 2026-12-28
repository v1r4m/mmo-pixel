import { readConfig } from './config.ts';
import { startServer } from './server.ts';

const server = await startServer(readConfig());
console.info(`서버가 켜졌다: http://localhost:${server.port}`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    void server.close();
  });
}
