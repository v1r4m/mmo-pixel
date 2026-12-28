import { readConfig } from '../config.ts';
import { migrateDatabase } from './client.ts';

await migrateDatabase(readConfig().databaseUrl);
console.info('DB를 최신 스키마로 맞췄다');
