import { request as httpRequest, type Server } from 'node:http';

import { shutdownOtelMetricsSdk } from '@forepath/shared/shared/util-otel-core';
import express from 'express';

import { createFrontendOtelRequestHandler, normalizeOtelHttpMethod, registerOtelMetrics } from './otel-metrics';
import { markOtelRouteGroup } from './otel-route-group';

const enabledEnv = {
  OTEL_ENABLED: 'true',
  OTEL_USERNAME: 'otel',
  OTEL_PASSWORD: 'secret',
} as NodeJS.ProcessEnv;
const validAuth = `Basic ${Buffer.from('otel:secret').toString('base64')}`;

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

function buildApp(env: NodeJS.ProcessEnv): { app: express.Express; enabled: boolean } {
  const app = express();
  const registration = registerOtelMetrics(app, { applicationId: 'test-frontend', env, hostMetrics: false });

  app.get('/config', (_req, res) => {
    markOtelRouteGroup(res, 'runtime_config');
    res.json({});
  });
  app.get('/assets/app.js', (_req, res) => {
    res.type('application/javascript').send('console.log(1)');
  });
  app.get('/redirect', (_req, res) => {
    res.redirect(302, '/en/redirect');
  });
  // SSR / SPA fallback stand-in: answers every other path (including the metrics path when disabled).
  app.get('*', (_req, res) => {
    markOtelRouteGroup(res, 'ssr');
    res.status(200).send('<html>ssr</html>');
  });

  return { app, enabled: registration.enabled };
}

async function listen(app: express.Express): Promise<{ server: Server; port: number }> {
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  const address = server.address();

  return { server, port: typeof address === 'object' && address ? address.port : 0 };
}

function close(server: Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe('frontend OTEL metrics', () => {
  afterAll(async () => {
    await shutdownOtelMetricsSdk();
  });

  it('normalizes HTTP methods to a fixed set', () => {
    expect(normalizeOtelHttpMethod('get')).toBe('GET');
    expect(normalizeOtelHttpMethod('PROPFIND')).toBe('other');
    expect(normalizeOtelHttpMethod(undefined)).toBe('other');
  });

  describe('when disabled (kill switch off)', () => {
    it('registers nothing; the metrics path falls through to the SSR/SPA fallback', async () => {
      expect(createFrontendOtelRequestHandler({ applicationId: 'x', env: { OTEL_ENABLED: 'false' } })).toBeNull();

      const { app, enabled } = buildApp({ OTEL_ENABLED: 'true', OTEL_USERNAME: 'otel' });
      const { server, port } = await listen(app);

      try {
        const response = await get(port, '/otel/metrics', { authorization: validAuth });

        expect(enabled).toBe(false);
        expect(response.status).toBe(200);
        expect(response.body).toContain('<html>ssr</html>');
      } finally {
        await close(server);
      }
    });
  });

  describe('when enabled', () => {
    let server: Server;
    let port: number;

    beforeAll(async () => {
      const built = buildApp(enabledEnv);

      expect(built.enabled).toBe(true);
      ({ server, port } = await listen(built.app));
    });

    afterAll(async () => {
      await close(server);
    });

    it('rejects scrapes without valid credentials (401, never SSR)', async () => {
      const missing = await get(port, '/otel/metrics');
      const wrong = await get(port, '/otel/metrics', {
        authorization: `Basic ${Buffer.from('otel:wrong').toString('base64')}`,
      });

      expect(missing.status).toBe(401);
      expect(missing.headers['www-authenticate']).toBe('Basic realm="OpenTelemetry"');
      expect(missing.body).not.toContain('ssr');
      expect(wrong.status).toBe(401);
    });

    it('records request metrics by fixed route group and serves them with valid credentials', async () => {
      await get(port, '/config');
      await get(port, '/assets/app.js');
      await get(port, '/redirect');
      await get(port, '/de/some/page?with=query');

      const response = await get(port, '/otel/metrics?x=1', { authorization: validAuth });

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toContain('otel_enabled');

      const counterLines = response.body.split('\n').filter((line) => line.startsWith('frontend_http_requests_total{'));
      const hasLine = (...parts: string[]): boolean =>
        counterLines.some((line) => parts.every((part) => line.includes(part)));

      expect(hasLine('route_group="runtime_config"', 'status_class="2xx"', 'method="GET"')).toBe(true);
      expect(hasLine('route_group="static"', 'status_class="2xx"')).toBe(true);
      expect(hasLine('route_group="other"', 'status_class="3xx"')).toBe(true);
      expect(hasLine('route_group="ssr"', 'status_class="2xx"')).toBe(true);
      expect(counterLines.every((line) => /route_group="(static|runtime_config|ssr|index|other)"/.test(line))).toBe(
        true,
      );
      expect(response.body).toContain('frontend_http_request_duration_ms_bucket');
      // Raw paths never become labels; scrapes are not counted.
      expect(response.body).not.toContain('/de/some/page');
      expect(response.body).not.toMatch(/route_group="[^"]*metrics/);
    });
  });
});
