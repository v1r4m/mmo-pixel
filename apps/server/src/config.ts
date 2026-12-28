/** compose.yaml의 로컬 DB */
const LOCAL_DB = 'postgres://caravan:caravan@127.0.0.1:5442/caravan';

export interface Config {
  readonly databaseUrl: string;
  readonly port: number;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL || (env.NODE_ENV === 'production' ? '' : LOCAL_DB);
  if (!databaseUrl) throw new Error('배포에서는 DATABASE_URL을 정해야 한다');
  const port = Number(env.PORT || 2567);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT가 잘못됐다: ${env.PORT}`);
  return { databaseUrl, port };
}
