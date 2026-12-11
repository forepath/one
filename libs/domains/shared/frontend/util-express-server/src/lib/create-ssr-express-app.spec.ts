import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CommonEngine } from '@angular/ssr/node';
import { fetchRuntimeConfigFromEnv } from '@forepath/shared/frontend/util-runtime-config-server';

import { createSsrExpressApp } from './create-ssr-express-app';
import { clearStaticMemoryCache } from './static-memory-cache';

jest.mock('@forepath/shared/frontend/util-runtime-config-server', () => ({
  fetchRuntimeConfigFromEnv: jest.fn(),
}));

// ESM-only package; the factory only needs the APP_BASE_HREF token from it.
jest.mock('@angular/common', () => ({ APP_BASE_HREF: 'APP_BASE_HREF' }));

// Stub Angular rendering: the spec is about routing between static files, redirects and SSR.
jest.mock('@angular/ssr/node', () => ({
  CommonEngine: jest.fn().mockImplementation(() => ({
    render: jest.fn(({ url }: { url: string }) =>
      Promise.resolve(`<html><head></head><body>ssr:${new URL(url).pathname}</body></html>`),
    ),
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

  async function get(path: string): Promise<{ status: number; location: string | null; body: string }> {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: 'manual',
      headers: { host: 'localhost' },
    });

    return { status: res.status, location: res.headers.get('location'), body: await res.text() };
  }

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
