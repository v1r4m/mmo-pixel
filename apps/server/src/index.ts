import { createServer } from 'node:http';
import { readConfig } from './config.ts';
import { connect, migrateDatabase } from './db/client.ts';
import { createApp } from './http/app.ts';

const { databaseUrl, port } = readConfig();
await migrateDatabase(databaseUrl);
const database = connect(databaseUrl);
const server = createServer(createApp(database.db));
server.listen(port, () => console.info(`서버가 켜졌다: http://localhost:${port}`));

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    server.close(() => void database.close());
    server.closeIdleConnections();
  });
}
