import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CommonEngine } from '@angular/ssr/node';
import { fetchRuntimeConfigFromEnv } from '@forepath/shared/frontend/util-runtime-config-server';

import { createSsrExpressApp, resolveRenderedStatus } from './create-ssr-express-app';
import { clearStaticMemoryCache } from './static-memory-cache';

jest.mock('@forepath/shared/frontend/util-runtime-config-server', () => ({
  fetchRuntimeConfigFromEnv: jest.fn(),
}));

// ESM-only packages; the factory only needs the APP_BASE_HREF and RESPONSE_INIT tokens from them.
jest.mock('@angular/common', () => ({ APP_BASE_HREF: 'APP_BASE_HREF' }));
jest.mock('@angular/core', () => ({ RESPONSE_INIT: 'RESPONSE_INIT' }));

interface RenderOptions {
  url: string;
  providers: { provide: unknown; useValue: unknown }[];
}

// Stub Angular rendering: the spec is about routing between static files, redirects and SSR. Like a not-found page,
// the stub sets status 404 on RESPONSE_INIT for `/missing...` paths.
jest.mock('@angular/ssr/node', () => ({
  CommonEngine: jest.fn().mockImplementation(() => ({
    render: jest.fn(({ url, providers }: RenderOptions) => {
      const pathname = new URL(url).pathname;
      const responseInit = providers.find((provider) => provider.provide === 'RESPONSE_INIT')?.useValue as
        | { status?: number }
        | undefined;

      if (responseInit && pathname.startsWith('/missing')) {
        responseInit.status = 404;
      }

      return Promise.resolve(`<html><head></head><body>ssr:${pathname}</body></html>`);
    }),
  })),
}));

describe('createSsrExpressApp', () => {
  let root: string;
  let server: ReturnType<ReturnType<typeof createSsrExpressApp>['app']['listen']>;
  let port: number;

  beforeEach(async () => {
    (fetchRuntimeConfigFromEnv as jest.Mock).mockResolvedValue(null);
    // Production layout after postbuild: server/<locale>/ next to server/browser/<locale>/ (docs and landings).
    root = mkdtempSync(join(tmpdir(), 'ssr-app-'));
    const serverDistFolder = join(root, 'server', 'de');
    const browserLocale = join(root, 'server', 'browser', 'de');

    mkdirSync(serverDistFolder, { recursive: true });
    writeFileSync(join(serverDistFolder, 'index.server.html'), '<html><head></head><body></body></html>');
    // A route folder without index.html (docs: browser/<locale>/docs/agenstra/...), plus a real asset.
    mkdirSync(join(browserLocale, 'docs', 'agenstra'), { recursive: true });
    writeFileSync(join(browserLocale, 'docs', 'agenstra', 'logo.svg'), '<svg/>');

    const { app } = createSsrExpressApp({
      apexDomains: ['localhost'],
      bootstrap: (() => undefined) as never,
      serverDistFolder,
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
    clearStaticMemoryCache();
  });

  async function get(
    path: string,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; location: string | null; body: string; etag: string | null }> {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: 'manual',
      headers: { host: 'localhost', ...headers },
    });

    return {
      status: res.status,
      location: res.headers.get('location'),
      body: await res.text(),
      etag: res.headers.get('etag'),
    };
  }

  it('answers with the status the rendered page set on RESPONSE_INIT (not-found page: 404 with its HTML)', async () => {
    const missing = await get('/missing/page');

    expect(missing.status).toBe(404);
    expect(missing.body).toContain('ssr:/missing/page');

    const found = await get('/pricing');

    expect(found.status).toBe(200);
    expect(found.body).toContain('ssr:/pricing');
  });

  it('gives every render its own RESPONSE_INIT, so a 404 does not leak into the next request', async () => {
    expect((await get('/missing')).status).toBe(404);
    expect((await get('/docs')).status).toBe(200);
    expect((await get('/missing')).status).toBe(404);
  });

  it('never answers a conditional request for a not-found render with 304', async () => {
    const first = await get('/missing');

    expect(first.status).toBe(404);
    expect(first.etag).toBeTruthy();

    const conditional = await get('/missing', { 'if-none-match': first.etag as string });

    expect(conditional.status).toBe(404);
    expect(conditional.body).toContain('ssr:/missing');
  });

  it('renders route folders without a trailing slash via SSR instead of redirecting (keeps the locale)', async () => {
    // Behind the delegating server `/de/docs` arrives as `/docs`; a `/docs/` redirect would drop `/de`.
    const docs = await get('/docs');

    expect(docs.status).toBe(200);
    expect(docs.location).toBeNull();
    expect(docs.body).toContain('ssr:/docs');

    const nested = await get('/docs/agenstra');

    expect(nested.status).toBe(200);
    expect(nested.body).toContain('ssr:/docs/agenstra');
  });

  it('still serves assets inside those folders from disk', async () => {
    const asset = await get('/docs/agenstra/logo.svg');

    expect(asset.status).toBe(200);
    expect(asset.body).toBe('<svg/>');
  });

  it('passes the render providers built from the locale browser folder to every render', async () => {
    const renderProviders = jest.fn(() => [{ provide: 'EXTRA', useValue: 1 }]);
    const { app } = createSsrExpressApp({
      apexDomains: ['localhost'],
      bootstrap: (() => undefined) as never,
      serverDistFolder: join(root, 'server', 'de'),
      renderProviders,
    });
    const engine = (CommonEngine as unknown as jest.Mock).mock.results.at(-1)?.value as { render: jest.Mock };
    const extra = app.listen(0, '127.0.0.1');

    await new Promise<void>((resolve) => extra.once('listening', () => resolve()));

    try {
      const res = await fetch(`http://127.0.0.1:${(extra.address() as AddressInfo).port}/docs/x`, {
        headers: { host: 'localhost' },
      });

      expect(res.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => extra.close(() => resolve()));
    }

    expect(renderProviders).toHaveBeenCalledTimes(1);
    expect(renderProviders).toHaveBeenCalledWith(join(root, 'server', 'browser', 'de'));
    expect(engine.render).toHaveBeenCalledWith(
      expect.objectContaining({ providers: expect.arrayContaining([{ provide: 'EXTRA', useValue: 1 }]) }),
    );
  });
});

describe('resolveRenderedStatus', () => {
  it.each([
    [{}, 200],
    [{ status: 404 }, 404],
    [{ status: 410 }, 410],
    [{ status: 200 }, 200],
    [{ status: 99 }, 200],
    [{ status: 600 }, 200],
    [{ status: 404.5 }, 200],
  ])('maps %p to %p', (responseInit, expected) => {
    expect(resolveRenderedStatus(responseInit)).toBe(expected);
  });
});
