import { createServer, request as httpRequest, type Server } from 'node:http';

import { incrementCounter } from './otel-meters';
import { isOtelMetricsRequestPath, normalizeOtelRequestPath, serveOtelMetricsRequest } from './otel-metrics-http';
import { shutdownOtelMetricsSdk, startOtelMetricsSdk } from './otel-metrics-sdk';
import { resolveOtelRuntimeConfig } from './otel-runtime.config';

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

describe('otel-metrics-http', () => {
  const credentials = { username: 'otel', password: 'secret' };
  let server: Server;
  let port: number;

  beforeAll(async () => {
    server = createServer((req, res) => serveOtelMetricsRequest(req, res, credentials));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();

    port = typeof address === 'object' && address ? address.port : 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await shutdownOtelMetricsSdk();
  });

  it('normalizes request paths and matches the metrics path', () => {
    expect(normalizeOtelRequestPath('/otel/metrics/?x=1')).toBe('/otel/metrics');
    expect(normalizeOtelRequestPath(undefined)).toBe('/');
    expect(isOtelMetricsRequestPath('/otel/metrics?debug', '/otel/metrics')).toBe(true);
    expect(isOtelMetricsRequestPath('/otel/metrics-x', '/otel/metrics')).toBe(false);
  });

  it('returns 404 while no exporter runs', async () => {
    const auth = `Basic ${Buffer.from('otel:secret').toString('base64')}`;
    const response = await get(port, '/otel/metrics', { authorization: auth });

    expect(response.status).toBe(404);
  });

  it('returns 401 with a Basic challenge without valid credentials', async () => {
    const missing = await get(port, '/otel/metrics');
    const wrong = await get(port, '/otel/metrics', {
      authorization: `Basic ${Buffer.from('otel:nope').toString('base64')}`,
    });

    expect(missing.status).toBe(401);
    expect(missing.headers['www-authenticate']).toBe('Basic realm="OpenTelemetry"');
    expect(wrong.status).toBe(401);
  });

  it('serves the Prometheus exposition with valid credentials', async () => {
    startOtelMetricsSdk(
      resolveOtelRuntimeConfig({ OTEL_ENABLED: 'true', ...{ OTEL_USERNAME: 'otel', OTEL_PASSWORD: 'secret' } }, 'svc'),
      {
        hostMetrics: false,
        env: {},
      },
    );
    incrementCounter('test.meter', 'test.requests', { outcome: 'ok' });

    const response = await get(port, '/otel/metrics', {
      authorization: `Basic ${Buffer.from('otel:secret').toString('base64')}`,
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('test_requests_total');
    expect(response.body).toContain('otel_enabled');
  });
});
