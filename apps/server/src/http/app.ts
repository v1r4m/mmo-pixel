import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { createGuest, recover } from '../services/auth.ts';

const BODY_LIMIT = 1024;
const RecoverBody = z.object({ code: z.string().max(64) });

/** 잘못 보낸 요청. 그대로 답이 된다 */
class Refusal extends Error {
  readonly status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Refusal(413, 'too_large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Refusal(400, 'bad_request');
  }
}

type Route = (db: Db, req: IncomingMessage) => Promise<Answer>;

const ROUTES: Readonly<Record<string, Route>> = {
  'GET /health': async (db) => {
    await db.execute(sql`select 1`);
    return { status: 200, body: { ok: true } };
  },
  'POST /auth/guest': async (db) => ({ status: 201, body: await createGuest(db) }),
  'POST /auth/recover': async (db, req) => {
    const body = RecoverBody.safeParse(await readJson(req));
    if (!body.success) throw new Refusal(400, 'bad_request');
    const found = await recover(db, body.data.code);
    if (!found.ok) throw new Refusal(found.reason === 'banned' ? 403 : 401, found.reason);
    return { status: 200, body: { accountId: found.accountId, token: found.token } };
  },
};

function send(res: ServerResponse, { status, body }: Answer): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    // 토큰과 복구 코드가 중간에 남지 않게 한다
    'cache-control': 'no-store',
    // 덜 읽은 본문이 다음 요청으로 읽히지 않게 끊는다
    ...(status === 413 && { connection: 'close' }),
  });
  res.end(JSON.stringify(body));
}

export function createApp(db: Db): RequestListener {
  return async (req, res) => {
    try {
      const path = (req.url ?? '/').split('?', 1)[0];
      const key = `${req.method} ${path}`;
      const route = Object.hasOwn(ROUTES, key) ? ROUTES[key] : undefined;
      if (!route) throw new Refusal(404, 'not_found');
      send(res, await route(db, req));
    } catch (error) {
      if (error instanceof Refusal)
        return send(res, { status: error.status, body: { error: error.message } });
      // 질의 오류에는 해시가 실릴 수 있어 까닭만 적는다
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      console.error('요청 처리 실패:', cause instanceof Error ? cause.message : 'unknown');
      if (!res.headersSent) send(res, { status: 503, body: { error: 'unavailable' } });
    }
  };
}
