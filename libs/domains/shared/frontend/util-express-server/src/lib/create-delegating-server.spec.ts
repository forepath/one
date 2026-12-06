import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  createDelegatingServer,
  defaultLoadLocaleServerModule,
  resolveLocaleFromRequest,
  resolveLocalizedStaticFilePath,
  startDelegatingServerFromImportMetaUrl,
  type LocaleExpressHandler,
  type LocaleServerModuleLoader,
} from './create-delegating-server';
import { clearStaticMemoryCache, warmStaticMemoryCache } from './static-memory-cache';

async function httpGet(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];

        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
            headers: res.headers as Record<string, string | string[] | undefined>,
          });
        });
      },
    );

    req.on('error', reject);
    req.end();
  });
}

function closeServer(server: { close: (cb: (error?: Error | null) => void) => void }): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

function createLocaleLoader(handlers: Record<string, LocaleExpressHandler>): LocaleServerModuleLoader {
  return async (serverPath) => {
    for (const [locale, handler] of Object.entries(handlers)) {
      if (serverPath.includes(`${join(locale, 'server.mjs')}`)) {
        return { default: handler };
      }
    }

    throw new Error(`No mocked handler for ${serverPath}`);
  };
}

describe('create-delegating-server', () => {
  let serverRoot: string;
  const enHandler: LocaleExpressHandler = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(`ssr-en:${req.url || ''}`);
  };
  const deHandler: LocaleExpressHandler = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(`ssr-de:${req.url || ''}`);
  };

  beforeEach(() => {
    clearStaticMemoryCache();
    serverRoot = mkdtempSync(join(tmpdir(), 'delegating-server-'));
    mkdirSync(join(serverRoot, 'browser', 'en'), { recursive: true });
    mkdirSync(join(serverRoot, 'browser', 'de'), { recursive: true });
    writeFileSync(join(serverRoot, 'browser', 'en', 'index.html'), '<html>en-home</html>');
    writeFileSync(join(serverRoot, 'browser', 'en', 'app.js'), 'console.log("en")');
    writeFileSync(join(serverRoot, 'browser', 'en', 'main-ABCDEFGH.js'), 'console.log("hashed")');
    writeFileSync(join(serverRoot, 'browser', 'en', 'about.html'), '<html>about</html>');
    mkdirSync(join(serverRoot, 'browser', 'en', 'pricing'), { recursive: true });
    writeFileSync(join(serverRoot, 'browser', 'en', 'pricing', 'index.html'), '<html>pricing</html>');
    mkdirSync(join(serverRoot, 'en'), { recursive: true });
    mkdirSync(join(serverRoot, 'de'), { recursive: true });
    writeFileSync(join(serverRoot, 'en', 'server.mjs'), '// placeholder for existsSync\n');
    writeFileSync(join(serverRoot, 'de', 'server.mjs'), '// placeholder for existsSync\n');
  });

  afterEach(() => {
    clearStaticMemoryCache();
    rmSync(serverRoot, { recursive: true, force: true });
  });

  describe('resolveLocalizedStaticFilePath', () => {
    it('returns null for source maps', () => {
      expect(resolveLocalizedStaticFilePath(join(serverRoot, 'browser', 'en'), '/app.js.map')).toBeNull();
    });

    it('resolves extensionless .html siblings from cache', async () => {
      const browserEn = join(serverRoot, 'browser', 'en');

      await warmStaticMemoryCache([browserEn], {});

      expect(resolveLocalizedStaticFilePath(browserEn, '/about')).toBe(join(browserEn, 'about.html'));
    });

    it('resolves extensionless .html siblings from disk when uncached', () => {
      const browserEn = join(serverRoot, 'browser', 'en');

      expect(resolveLocalizedStaticFilePath(browserEn, '/about')).toBe(join(browserEn, 'about.html'));
    });
  });

  describe('resolveLocaleFromRequest', () => {
    it('falls back to the default locale', () => {
      expect(
        resolveLocaleFromRequest({ url: '/pricing', headers: { host: 'localhost' } } as never, ['en', 'de'], 'en'),
      ).toBe('en');
    });
  });

  describe('defaultLoadLocaleServerModule', () => {
    it('dynamically imports a locale server module path', async () => {
      const loaded = await defaultLoadLocaleServerModule(join(serverRoot, 'en', 'server.mjs'));

      expect(loaded).toEqual(expect.objectContaining({ default: expect.anything() }));
    });
  });

  describe('createDelegatingServer', () => {
    it('serves prerender HTML and assets from the memory cache', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en', 'de'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler, de: deHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const home = await httpGet(port, '/');

        expect(home.status).toBe(200);
        expect(home.body).toContain('en-home');
        expect(home.body).toContain('id="runtime-config"');
        expect(String(home.headers['cache-control'])).toContain('must-revalidate');
        expect(String(home.headers['etag'])).toMatch(/^"sha256-/);
        expect(home.headers['last-modified']).toBeTruthy();

        const pricing = await httpGet(port, '/en/pricing');

        expect(pricing.status).toBe(200);
        expect(pricing.body).toContain('pricing');

        const asset = await httpGet(port, '/en/app.js');

        expect(asset.status).toBe(200);
        expect(asset.body).toContain('console.log');
        expect(String(asset.headers['cache-control'])).toBe('public, max-age=0, must-revalidate');
        expect(String(asset.headers['etag'])).toMatch(/^"sha256-/);
        expect(asset.headers['last-modified']).toBeTruthy();

        const hashed = await httpGet(port, '/en/main-ABCDEFGH.js');

        expect(hashed.status).toBe(200);
        expect(String(hashed.headers['cache-control'])).toBe('public, max-age=31536000, immutable');

        const revalidated = await httpGet(port, '/en/app.js', {
          'if-none-match': String(asset.headers['etag']),
        });

        expect(revalidated.status).toBe(304);
        expect(revalidated.body).toBe('');
        expect(String(revalidated.headers['etag'])).toBe(String(asset.headers['etag']));
      } finally {
        await closeServer(handle.server);
      }
    });

    it('discovers its locales from the locale server folders and honours the URL prefix', async () => {
      // fr ships a locale server, so it is served without being configured; es (no server.mjs) and the shared
      // browser/ tree are not locales.
      mkdirSync(join(serverRoot, 'fr'), { recursive: true });
      writeFileSync(join(serverRoot, 'fr', 'server.mjs'), '// placeholder for existsSync\n');
      mkdirSync(join(serverRoot, 'es'), { recursive: true });

      const frHandler: LocaleExpressHandler = (req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`ssr-fr:${req.url || ''}`);
      };
      const handle = createDelegatingServer({
        serverRoot,
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler, de: deHandler, fr: frHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      // Typical German browser: also lists English, which must not override an explicit /de/ URL.
      const germanBrowser = { 'accept-language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7' };

      try {
        expect((await httpGet(port, '/de/checkout', germanBrowser)).body).toBe('ssr-de:/checkout');
        expect((await httpGet(port, '/en/checkout', germanBrowser)).body).toBe('ssr-en:/checkout');
        expect((await httpGet(port, '/fr/checkout', germanBrowser)).body).toBe('ssr-fr:/checkout');
        // es was not discovered: no prefix match, so the visitor preference decides and the path stays as is.
        expect((await httpGet(port, '/es/checkout', germanBrowser)).body).toBe('ssr-de:/es/checkout');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('lets proxies discover content changes at stable URLs after a deploy', async () => {
      writeFileSync(join(serverRoot, 'browser', 'en', 'monaco-editor.js'), '/* monaco v1 */');

      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const htmlBefore = await httpGet(port, '/');
        const monacoBefore = await httpGet(port, '/en/monaco-editor.js');
        const htmlEtag = String(htmlBefore.headers['etag']);
        const monacoEtag = String(monacoBefore.headers['etag']);

        expect(String(monacoBefore.headers['cache-control'])).toBe('public, max-age=0, must-revalidate');

        // Simulate a deploy that keeps the same URL for HTML/Monaco but changes bytes,
        // and introduces a new fingerprinted bundle name.
        writeFileSync(join(serverRoot, 'browser', 'en', 'index.html'), '<html>en-home-v2</html>');
        writeFileSync(join(serverRoot, 'browser', 'en', 'monaco-editor.js'), '/* monaco v2 patched */');
        writeFileSync(join(serverRoot, 'browser', 'en', 'main-NEWHASH2.js'), 'console.log("v2")');
        clearStaticMemoryCache();
        await warmStaticMemoryCache([join(serverRoot, 'browser')]);

        const htmlAfter = await httpGet(port, '/', { 'if-none-match': htmlEtag });

        expect(htmlAfter.status).toBe(200);
        expect(htmlAfter.body).toContain('en-home-v2');
        expect(String(htmlAfter.headers['etag'])).not.toBe(htmlEtag);

        const monacoAfter = await httpGet(port, '/en/monaco-editor.js', { 'if-none-match': monacoEtag });

        expect(monacoAfter.status).toBe(200);
        expect(monacoAfter.body).toContain('v2 patched');
        expect(String(monacoAfter.headers['etag'])).not.toBe(monacoEtag);

        const newHashed = await httpGet(port, '/en/main-NEWHASH2.js');

        expect(newHashed.status).toBe(200);
        expect(String(newHashed.headers['cache-control'])).toBe('public, max-age=31536000, immutable');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('sends security headers on every response and a matching CSP nonce in prerendered HTML', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        env: { NODE_ENV: 'production' },
        cspThirdPartySources: { frameSrc: ['https://challenges.cloudflare.com'] },
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const home = await httpGet(port, '/');
        const csp = String(home.headers['content-security-policy']);
        const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];

        expect(home.status).toBe(200);
        expect(nonce).toBeTruthy();
        expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
        expect(csp).toContain("frame-src 'self' blob: https://challenges.cloudflare.com");
        expect(home.body).toContain(`<script nonce="${nonce}" type="application/json" id="runtime-config">`);
        expect(String(home.headers['cache-control'])).toBe('private, max-age=0, must-revalidate');
        expect(home.headers['x-content-type-options']).toBe('nosniff');
        expect(home.headers['x-frame-options']).toBe('DENY');
        expect(home.headers['x-powered-by']).toBeUndefined();

        const again = await httpGet(port, '/');

        expect(String(again.headers['content-security-policy'])).not.toContain(`'nonce-${nonce}'`);

        const revalidated = await httpGet(port, '/', { 'if-none-match': String(home.headers['etag']) });

        expect(revalidated.status).toBe(304);
        expect(revalidated.headers['content-security-policy']).toBeUndefined();

        const asset = await httpGet(port, '/en/app.js');

        expect(asset.headers['content-security-policy']).toBeDefined();
        expect(asset.headers['x-content-type-options']).toBe('nosniff');

        const ssr = await httpGet(port, '/en/missing-page');

        expect(ssr.headers['content-security-policy']).toBeDefined();
      } finally {
        await closeServer(handle.server);
      }
    });

    it('does not resolve traversal paths to static files', () => {
      const browserEn = join(serverRoot, 'browser', 'en');

      writeFileSync(join(serverRoot, 'secret.txt'), 'secret');

      expect(resolveLocalizedStaticFilePath(browserEn, '/../../secret.txt')).toBeNull();
      expect(resolveLocalizedStaticFilePath(browserEn, '/%2e%2e/%2e%2e/secret.txt')).toBeNull();
      expect(resolveLocalizedStaticFilePath(browserEn, '/..\\..\\secret.txt')).toBeNull();
      expect(resolveLocalizedStaticFilePath(browserEn, '/app.js')).toBe(join(browserEn, 'app.js'));
    });

    it('returns 404 for source maps before locale handling', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/main.js.map');

        expect(response.status).toBe(404);
        expect(response.body).toBe('');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('delegates to the locale SSR handler when no static file exists', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/en/missing-page?x=1');

        expect(response.status).toBe(200);
        expect(response.body).toBe('ssr-en:/missing-page?x=1');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('delegates to SSR when static output is bypassed for a route', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        shouldBypassStatic: (pathname) => pathname === '/',
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/');

        expect(response.status).toBe(200);
        expect(response.body).toBe('ssr-en:/');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('serves from disk when the memory cache was cleared after warm', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await handle.listen();
      clearStaticMemoryCache();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/app.js');

        expect(response.status).toBe(200);
        expect(response.body).toContain('console.log');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('returns 500 when the locale server was not loaded', async () => {
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['fr'],
        defaultLocale: 'fr',
        port: 0,
        loadLocaleServerModule: async () => ({ default: enHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/');

        expect(response.status).toBe(500);
        expect(response.body).toContain('Locale server not found');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('skips locale modules that do not export a default handler', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: async () => ({ default: { nope: true } }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('did not export a default request handler'));
        const response = await httpGet(port, '/');

        expect(response.status).toBe(500);
      } finally {
        warn.mockRestore();
        await closeServer(handle.server);
      }
    });

    it('skips locale modules that fail to import', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: async () => {
          throw new Error('boom');
        },
      });

      await handle.listen();

      try {
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('Failed to load server for locale en:'), 'boom');
      } finally {
        warn.mockRestore();
        await closeServer(handle.server);
      }
    });

    it('returns 500 when the request handler throws before headers are sent', async () => {
      const throwingHandler: LocaleExpressHandler = () => {
        throw new Error('handler failed');
      };
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: throwingHandler }),
      });

      await handle.listen();
      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/no-static');

        expect(response.status).toBe(500);
        expect(response.body).toBe('Internal Server Error');
        expect(errorSpy).toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
        await closeServer(handle.server);
      }
    });

    it('rejects listen when the port is already in use', async () => {
      const blocker = createServer(() => undefined);

      await new Promise<void>((resolve, reject) => {
        blocker.listen(0, '127.0.0.1', () => resolve());
        blocker.once('error', reject);
      });
      const blockerAddress = blocker.address();
      const busyPort = typeof blockerAddress === 'object' && blockerAddress ? blockerAddress.port : 0;
      const handle = createDelegatingServer({
        serverRoot,
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: busyPort,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await expect(handle.listen()).rejects.toThrow();
      await closeServer(blocker);
    });

    it('uses PORT env default when options omit port', async () => {
      const previousPort = process.env['PORT'];

      process.env['PORT'] = '0';

      try {
        const handle = createDelegatingServer({
          serverRoot,
          availableLocales: ['en'],
          loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
        });

        await handle.listen();
        const address = handle.server.address();
        const port = typeof address === 'object' && address ? address.port : 0;

        expect(port).toBeGreaterThan(0);
        await closeServer(handle.server);
      } finally {
        if (previousPort === undefined) {
          delete process.env['PORT'];
        } else {
          process.env['PORT'] = previousPort;
        }
      }
    });
  });

  describe('startDelegatingServerFromImportMetaUrl', () => {
    it('boots from the import meta directory and returns the handle', async () => {
      writeFileSync(join(serverRoot, 'marker.mjs'), '// entry marker\n');
      const handle = startDelegatingServerFromImportMetaUrl(pathToFileURL(join(serverRoot, 'marker.mjs')).href, {
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: 0,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await new Promise<void>((resolve, reject) => {
        if (handle.server.listening) {
          resolve();

          return;
        }

        handle.server.once('listening', () => resolve());
        handle.server.once('error', reject);
      });

      const address = handle.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      try {
        const response = await httpGet(port, '/');

        expect(response.status).toBe(200);
        expect(response.body).toContain('en-home');
      } finally {
        await closeServer(handle.server);
      }
    });

    it('exits the process when listen fails', async () => {
      const blocker = createServer(() => undefined);

      await new Promise<void>((resolve, reject) => {
        blocker.listen(0, '127.0.0.1', () => resolve());
        blocker.once('error', reject);
      });
      const blockerAddress = blocker.address();
      const busyPort = typeof blockerAddress === 'object' && blockerAddress ? blockerAddress.port : 0;
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      writeFileSync(join(serverRoot, 'marker.mjs'), '// entry marker\n');
      startDelegatingServerFromImportMetaUrl(pathToFileURL(join(serverRoot, 'marker.mjs')).href, {
        availableLocales: ['en'],
        defaultLocale: 'en',
        port: busyPort,
        loadLocaleServerModule: createLocaleLoader({ en: enHandler }),
      });

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(errorSpy).toHaveBeenCalled();
      expect(exitSpy).toHaveBeenCalledWith(1);

      exitSpy.mockRestore();
      errorSpy.mockRestore();
      await closeServer(blocker);
    });
  });
});
