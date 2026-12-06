import { closeSync, existsSync, fstatSync, openSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { stripLocalePrefixFromPath } from './localized-browser-dist';
import { createFrontendOtelRequestHandler } from './otel-metrics';
import { markOtelRouteGroup } from './otel-route-group';
import { resolveRequestPathWithinRoot } from './request-path';
import { writeHtmlFileWithRuntimeConfigToNodeResponse, warmRuntimeConfigCache } from './runtime-config-html';
import {
  type CspThirdPartySources,
  createSecurityHeadersMiddleware,
  type SecurityHeadersEnv,
} from './security-headers';
import {
  createCachedStaticFile,
  getCachedStaticFile,
  isHtmlStaticPath,
  isSourceMapPath,
  warmStaticMemoryCache,
  writeCachedStaticFileToNodeResponse,
} from './static-memory-cache';

export type LocaleExpressHandler = (req: IncomingMessage, res: ServerResponse) => unknown;

export type LocaleServerModuleLoader = (serverPath: string) => Promise<{ default?: unknown }>;

export interface CreateDelegatingServerOptions {
  /**
   * Absolute path to the directory that contains per-locale `server.mjs` folders
   * and the shared `browser/` tree (typically the compiled `server/` output dir).
   */
  serverRoot: string;
  availableLocales?: readonly string[];
  defaultLocale?: string;
  port?: number | string;
  shouldBypassStatic?: (pathname: string) => boolean;
  /**
   * Optional override for loading locale `server.mjs` modules (tests).
   * Defaults to a dynamic `import()` of the file URL.
   */
  loadLocaleServerModule?: LocaleServerModuleLoader;
  /**
   * OTEL service name fallback (when `OTEL_SERVICE_NAME` is unset). The delegating front answers
   * `OTEL_METRICS_PATH` itself and records every request once (locale SSR apps skip already-recorded ones).
   * Only active behind the OTEL kill switch.
   */
  otelApplicationId?: string;
  /** Test override for the process environment used by the OTEL kill switch. */
  env?: NodeJS.ProcessEnv;
  /** Host/process metrics when OTEL is enabled (default true). */
  otelHostMetrics?: boolean;
  /** Third parties the app embeds (Turnstile, Google Tag Manager, …) for the CSP. */
  cspThirdPartySources?: CspThirdPartySources;
}

export interface DelegatingServerHandle {
  server: Server;
  listen: () => Promise<void>;
}

/**
 * Resolves a filesystem path for a localized browser URL, including extensionless
 * prerender routes (`/pricing` → `pricing/index.html`).
 */
export function resolveLocalizedStaticFilePath(browserLocaleRoot: string, pathname: string): string | null {
  if (pathname.startsWith('/api/')) {
    return null;
  }

  if (isSourceMapPath(pathname)) {
    return null;
  }

  // Contained resolution: `..`, backslashes, NUL and encoded traversal characters never reach the filesystem.
  const directPath = pathname === '/' ? browserLocaleRoot : resolveRequestPathWithinRoot(browserLocaleRoot, pathname);

  if (!directPath) {
    return null;
  }

  const cachedDirect = getCachedStaticFile(directPath);

  if (cachedDirect) {
    return cachedDirect.absolutePath;
  }

  const indexPath = join(directPath, 'index.html');
  const cachedIndex = getCachedStaticFile(indexPath);

  if (cachedIndex) {
    return cachedIndex.absolutePath;
  }

  if (existsSync(directPath)) {
    const stat = statSync(directPath);

    if (stat.isFile()) {
      return directPath;
    }

    if (stat.isDirectory() && existsSync(indexPath) && statSync(indexPath).isFile()) {
      return indexPath;
    }
  }

  if (!pathname.includes('.') && pathname !== '/') {
    const htmlPath = `${directPath}.html`;
    const cachedHtml = getCachedStaticFile(htmlPath);

    if (cachedHtml) {
      return cachedHtml.absolutePath;
    }

    if (existsSync(htmlPath) && statSync(htmlPath).isFile()) {
      return htmlPath;
    }
  }

  return null;
}

export function resolveLocaleFromRequest(
  req: IncomingMessage,
  availableLocales: readonly string[],
  defaultLocale: string,
): string {
  // The Host header is irrelevant for the path; a fixed base keeps malformed hosts from throwing.
  const url = new URL(req.url || '/', 'http://localhost');
  const pathSegments = url.pathname.split('/').filter(Boolean);

  if (pathSegments.length > 0 && availableLocales.includes(pathSegments[0])) {
    return pathSegments[0];
  }

  const acceptLanguage = req.headers['accept-language'];

  if (acceptLanguage) {
    for (const locale of availableLocales) {
      if (acceptLanguage.toLowerCase().includes(locale.toLowerCase())) {
        return locale;
      }
    }
  }

  return defaultLocale;
}

function sendStaticFile(res: ServerResponse, filePath: string, req?: IncomingMessage): void {
  markOtelRouteGroup(res, 'static');

  if (isHtmlStaticPath(filePath)) {
    void writeHtmlFileWithRuntimeConfigToNodeResponse(res, filePath, req).catch((error: unknown) => {
      console.error('Failed to send HTML with runtime config:', error);

      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      }
    });

    return;
  }

  const cached = getCachedStaticFile(filePath);

  if (cached) {
    writeCachedStaticFileToNodeResponse(res, cached, req);

    return;
  }

  // One descriptor for metadata and content so both describe the same file.
  const fd = openSync(filePath, 'r');
  let diskCached: ReturnType<typeof createCachedStaticFile>;

  try {
    diskCached = createCachedStaticFile(filePath, readFileSync(fd), fstatSync(fd).mtimeMs);
  } finally {
    closeSync(fd);
  }

  writeCachedStaticFileToNodeResponse(res, diskCached, req);
}

export const defaultLoadLocaleServerModule: LocaleServerModuleLoader = async (serverPath) => {
  // eslint-disable-next-line no-unsanitized/method -- built locale bundle path from the fixed locale list
  return import(pathToFileURL(serverPath).href) as Promise<{ default?: unknown }>;
};

async function loadLocaleServers(
  serverRoot: string,
  availableLocales: readonly string[],
  loadLocaleServerModule: LocaleServerModuleLoader,
): Promise<Map<string, LocaleExpressHandler>> {
  const localeServers = new Map<string, LocaleExpressHandler>();

  for (const locale of availableLocales) {
    const serverPath = join(serverRoot, locale, 'server.mjs');

    if (!existsSync(serverPath)) {
      console.warn(`Server file not found for locale: ${locale} at ${serverPath}`);
      continue;
    }

    try {
      const serverModule = await loadLocaleServerModule(serverPath);
      const handler = serverModule.default as LocaleExpressHandler | undefined;

      if (typeof handler !== 'function') {
        console.warn(`Locale server for ${locale} did not export a default request handler`);
        continue;
      }

      localeServers.set(locale, handler);
      console.log(`Loaded server for locale: ${locale}`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      console.warn(`Failed to load server for locale ${locale}:`, message);
    }
  }

  return localeServers;
}

/**
 * Creates a Node HTTP front that serves localized prerender output first and
 * only delegates to per-locale Express SSR apps when no static file exists.
 */
export function createDelegatingServer(options: CreateDelegatingServerOptions): DelegatingServerHandle {
  const availableLocales = options.availableLocales ?? ['en', 'de'];
  const defaultLocale = options.defaultLocale ?? 'en';
  const port = options.port ?? process.env['PORT'] ?? 4000;
  const { serverRoot, shouldBypassStatic } = options;
  const loadLocaleServerModule = options.loadLocaleServerModule ?? defaultLoadLocaleServerModule;
  const otelRequestHandler = createFrontendOtelRequestHandler({
    applicationId: options.otelApplicationId ?? 'frontend-server',
    env: options.env,
    hostMetrics: options.otelHostMetrics,
  });
  // Every response (prerendered files, SSR, errors) gets the security headers and its CSP nonce; the locale Express
  // apps reuse that nonce for the same response.
  const securityHeaders = createSecurityHeadersMiddleware(options.env as SecurityHeadersEnv | undefined, {
    thirdPartySources: options.cspThirdPartySources,
  });
  let localeServers = new Map<string, LocaleExpressHandler>();
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      securityHeaders(req, res, () => undefined);

      // Metrics scrape (Basic auth) is answered before locale resolution and static lookup.
      if (otelRequestHandler?.(req, res)) {
        return;
      }

      const requestUrl = new URL(req.url || '/', 'http://localhost');

      if (isSourceMapPath(requestUrl.pathname)) {
        res.writeHead(404);
        res.end();

        return;
      }

      const locale = resolveLocaleFromRequest(req, availableLocales, defaultLocale);
      const localeServer = localeServers.get(locale);

      if (!localeServer) {
        console.error(`No server found for locale: ${locale}`);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error: Locale server not found');

        return;
      }

      const pathnameForLocale = stripLocalePrefixFromPath(requestUrl.pathname, locale);
      const browserLocaleRoot = join(serverRoot, 'browser', locale);
      const staticFilePath = shouldBypassStatic?.(pathnameForLocale)
        ? null
        : resolveLocalizedStaticFilePath(browserLocaleRoot, pathnameForLocale);

      if (staticFilePath) {
        sendStaticFile(res, staticFilePath, req);

        return;
      }

      const previousUrl = req.url;

      req.url = `${pathnameForLocale}${requestUrl.search}`;

      try {
        await localeServer(req, res);
      } finally {
        req.url = previousUrl;
      }
    } catch (error: unknown) {
      console.error('Error handling request:', error);

      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      }
    }
  });

  return {
    server,
    listen: async () => {
      await warmStaticMemoryCache([join(serverRoot, 'browser')]);
      await warmRuntimeConfigCache();
      localeServers = await loadLocaleServers(serverRoot, availableLocales, loadLocaleServerModule);

      await new Promise<void>((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port, () => {
          server.off('error', rejectListen);
          console.log(`Delegating server running on http://localhost:${port}`);
          console.log(`Available locales: ${availableLocales.join(', ')}`);
          console.log(`Default locale: ${defaultLocale}`);
          resolveListen();
        });
      });
    },
  };
}

/**
 * Boots a delegating server whose `serverRoot` is the directory containing this
 * module (typical production layout after postbuild copies `server.mjs` next to
 * locale folders and `browser/`).
 */
export function startDelegatingServerFromImportMetaUrl(
  importMetaUrl: string,
  options: Omit<CreateDelegatingServerOptions, 'serverRoot'> = {},
): DelegatingServerHandle {
  const serverRoot = dirname(fileURLToPath(importMetaUrl));
  const handle = createDelegatingServer({ ...options, serverRoot });

  void handle.listen().catch((error: unknown) => {
    console.error('Failed to initialize server:', error);
    process.exit(1);
  });

  return handle;
}
