import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'vite';

const CHROME = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));

export interface Page {
  /** 이동하고 `window.__caravan`이 몇 프레임 그릴 때까지 기다린다. 물리 픽셀 크기 = width × dpr */
  open(path: string, view: { width: number; height: number; dpr?: number }): Promise<void>;
  evaluate<T>(expression: string): Promise<T>;
  screenshot(): Promise<Buffer>;
  /** open 이후 콘솔 오류·경고와 잡히지 않은 예외 */
  readonly problems: string[];
}

interface Reply {
  id?: number;
  method?: string;
  // biome-ignore lint/suspicious/noExplicitAny: 크롬 개발자 도구 프로토콜의 응답은 메시지마다 다르다
  params?: any;
  // biome-ignore lint/suspicious/noExplicitAny: 위와 같다
  result?: any;
  error?: { message: string };
}

/** 클라이언트 개발 서버와 헤드리스 Chrome을 띄워 일을 시키고 둘 다 닫는다. */
export async function withPage<T>(run: (page: Page) => Promise<T>): Promise<T> {
  if (!CHROME) throw new Error('Chrome을 찾지 못했다. CHROME 환경 변수에 경로를 지정한다');
  const temp = mkdtempSync(join(tmpdir(), 'caravan-shot-'));
  const profile = join(temp, 'chrome');
  const server = await createServer({
    // 여러 캡처를 동시에 돌려도 서로의 캐시를 건드리지 않는다
    cacheDir: join(temp, 'vite'),
    root: join(import.meta.dirname, '../../apps/client'),
    server: { port: 0, host: '127.0.0.1', hmr: false },
    logLevel: 'error',
  });
  await server.listen();
  const base = server.resolvedUrls?.local[0] ?? '';
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      '--enable-unsafe-webgpu',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const exited = new Promise((resolve) => chrome.once('exit', resolve));
  try {
    return await run(await connect(profile, base));
  } finally {
    chrome.kill();
    await exited;
    await server.close();
    // Chrome의 자식 프로세스가 잠깐 더 쓸 수 있다. 임시 폴더라 끝내 못 지워도 결과와는 무관하다
    await rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
  }
}

async function poll<T>(what: string, ms: number, probe: () => Promise<T | undefined>): Promise<T> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const value = await probe().catch(() => undefined);
    if (value !== undefined) return value;
    await sleep(50);
  }
  throw new Error(`시간 초과: ${what}`);
}

async function connect(profile: string, base: string): Promise<Page> {
  const url = await poll('Chrome 시작', 15000, async () => {
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
      type: string;
      webSocketDebuggerUrl: string;
    }[];
    return targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  });
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });

  const problems: string[] = [];
  const waiting = new Map<number, (reply: Reply) => void>();
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(String(data)) as Reply;
    if (reply.id !== undefined) {
      waiting.get(reply.id)?.(reply);
      waiting.delete(reply.id);
    } else if (reply.method === 'Runtime.exceptionThrown') {
      const d = reply.params.exceptionDetails;
      problems.push(d.exception?.description ?? d.text);
    } else if (reply.method === 'Runtime.consoleAPICalled' && /error|warning/.test(reply.params.type)) {
      const text = reply.params.args.map(
        (a: { value?: unknown; description?: string }) => a.value ?? a.description,
      );
      problems.push(`${reply.params.type}: ${text.join(' ')}`);
    } else if (reply.method === 'Log.entryAdded' && reply.params.entry.level === 'error') {
      problems.push(`${reply.params.entry.text} ${reply.params.entry.url ?? ''}`);
    }
  };
  let next = 0;
  const send = (method: string, params: object = {}): Promise<Reply['result']> =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, (r) =>
        r.error ? reject(new Error(`${method}: ${r.error.message}`)) : resolve(r.result),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });
  await Promise.all([send('Runtime.enable'), send('Page.enable'), send('Log.enable')]);

  const evaluate: Page['evaluate'] = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  return {
    problems,
    evaluate,
    async open(path, { width, height, dpr = 1 }) {
      await send('Page.navigate', { url: 'about:blank' });
      problems.length = 0;
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: dpr,
        mobile: false,
      });
      await send('Page.navigate', { url: new URL(path, base).href });
      const state = await poll(`${path} 그리기`, 30000, () =>
        evaluate<{ error?: string } | undefined>(
          'window.__caravan && (window.__caravan.error || window.__caravan.frames > 3) ? window.__caravan : undefined',
        ),
      );
      if (state.error) throw new Error(state.error);
    },
    async screenshot() {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(data, 'base64');
    },
  };
}
