import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { shutdownOtelMetricsSdk } from '@forepath/shared/shared/util-otel-core';

import { createDelegatingServer, type LocaleExpressHandler } from './create-delegating-server';
import { markOtelRouteGroup } from './otel-route-group';
import { clearStaticMemoryCache } from './static-memory-cache';

function get(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string; headers: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: '127.0.0.1', port, path, method: 'GET', headers }, (res) => {
      const chunks: Buffer[] = [];

      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }),
      );
    });

    req.on('error', reject);
    req.end();
  });
}

describe('create-delegating-server OTEL metrics', () => {
  let serverRoot: string;
  const localeCalls: string[] = [];
  const enHandler: LocaleExpressHandler = (req, res) => {
    localeCalls.push(req.url ?? '');
    markOtelRouteGroup(res, 'ssr');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html>ssr</html>');
  };

  beforeEach(() => {
    clearStaticMemoryCache();
    localeCalls.length = 0;
    serverRoot = mkdtempSync(join(tmpdir(), 'delegating-otel-'));
    mkdirSync(join(serverRoot, 'browser', 'en'), { recursive: true });
    writeFileSync(join(serverRoot, 'browser', 'en', 'app.js'), 'console.log("en")');
    mkdirSync(join(serverRoot, 'en'), { recursive: true });
    writeFileSync(join(serverRoot, 'en', 'server.mjs'), '// placeholder for existsSync\n');
  });

  afterEach(() => {
    clearStaticMemoryCache();
    rmSync(serverRoot, { recursive: true, force: true });
  });

  afterAll(async () => {
    await shutdownOtelMetricsSdk();
  });

  async function startServer(env: NodeJS.ProcessEnv) {
    const handle = createDelegatingServer({
      serverRoot,
      availableLocales: ['en'],
      defaultLocale: 'en',
      port: 0,
      otelApplicationId: 'test-landingpage',
      env,
      otelHostMetrics: false,
      loadLocaleServerModule: async () => ({ default: enHandler }),
    });

    await handle.listen();
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    return { handle, port };
  }

  it('delegates the metrics path to the locale app when OTEL is disabled', async () => {
    const { handle, port } = await startServer({ OTEL_ENABLED: 'false' });

    try {
      const response = await get(port, '/otel/metrics');

      expect(response.status).toBe(200);
      expect(response.body).toContain('ssr');
      expect(localeCalls).toEqual(['/otel/metrics']);
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });

  it('answers the metrics path itself with Basic auth and records static + SSR requests', async () => {
    const { handle, port } = await startServer({
      OTEL_ENABLED: 'true',
      OTEL_USERNAME: 'otel',
      OTEL_PASSWORD: 'secret',
    });

    try {
      const unauthorized = await get(port, '/otel/metrics');

      expect(unauthorized.status).toBe(401);
      expect(localeCalls).toEqual([]);

      await get(port, '/en/app.js');
      await get(port, '/en/pricing');

      const response = await get(port, '/otel/metrics', {
        authorization: `Basic ${Buffer.from('otel:secret').toString('base64')}`,
      });
      const counterLines = response.body.split('\n').filter((line) => line.startsWith('frontend_http_requests_total{'));

      expect(response.status).toBe(200);
      expect(localeCalls).toEqual(['/pricing']);
      expect(counterLines.some((line) => line.includes('route_group="static"'))).toBe(true);
      expect(counterLines.some((line) => line.includes('route_group="ssr"'))).toBe(true);
      expect(response.body).not.toContain('/pricing');
    } finally {
      await new Promise<void>((resolve) => handle.server.close(() => resolve()));
    }
  });
});
