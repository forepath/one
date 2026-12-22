import { join } from 'node:path';

import { APP_BASE_HREF } from '@angular/common';
import { RESPONSE_INIT, type ResponseInit, type StaticProvider } from '@angular/core';
import { CommonEngine } from '@angular/ssr/node';
import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { resolveLocalizedBrowserDistFolder } from './localized-browser-dist';
import { registerOtelMetrics } from './otel-metrics';
import { createPlainTextErrorHandler, isValidHostHeader } from './plain-error-handler';
import {
  sendHtmlStringWithRuntimeConfig,
  transformCachedFileWithRuntimeConfig,
  warmRuntimeConfigCache,
} from './runtime-config-html';
import { registerRuntimeConfigEndpoint } from './runtime-config-route';
import { type CspThirdPartySources, createSecurityHeadersMiddleware } from './security-headers';
import { buildSsrAllowedHosts } from './ssr-allowed-hosts';
import {
  createMemoryStaticMiddleware,
  getStaticCacheControlHeader,
  isHtmlStaticPath,
  warmStaticMemoryCache,
  type StaticMemoryCacheStats,
} from './static-memory-cache';

export type SsrExpressBootstrap = Parameters<CommonEngine['render']>[0]['bootstrap'];

export interface CreateSsrExpressAppOptions {
  apexDomains: readonly string[];
  bootstrap: SsrExpressBootstrap;
  serverDistFolder: string;
  shouldBypassStatic?: (pathname: string) => boolean;
  /**
   * OTEL service name fallback (when `OTEL_SERVICE_NAME` is unset). Metrics are only active behind the
   * OTEL kill switch (`OTEL_ENABLED=true` + `OTEL_USERNAME`/`OTEL_PASSWORD`).
   */
  otelApplicationId?: string;
  /** Third parties the app embeds (Turnstile, Google Tag Manager, …) for the CSP. */
  cspThirdPartySources?: CspThirdPartySources;
  /**
   * Extra providers for every SSR render, built once at creation from the locale's browser dist folder (e.g. the docs
   * page index). Must not depend on the request.
   */
  renderProviders?: (browserDistFolder: string) => StaticProvider[];
  /**
   * Extra request handlers, built once at creation from the locale's browser dist folder, that run before static
   * files and SSR (e.g. the docs fallback redirect for untranslated pages).
   */
  requestHandlers?: (browserDistFolder: string) => RequestHandler[];
}

export const DEFAULT_FRONTEND_OTEL_APPLICATION_ID = 'frontend-server';

/**
 * Status for a server-rendered page: the status the page set on `RESPONSE_INIT` when it is a valid HTTP status
 * (100-599), otherwise 200.
 */
export function resolveRenderedStatus(responseInit: Pick<ResponseInit, 'status'>): number {
  const { status } = responseInit;

  return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599 ? status : 200;
}

export interface SsrExpressAppHandle {
  app: Express;
  browserDistFolder: string;
  warmStaticCache: () => Promise<StaticMemoryCacheStats>;
}

/**
 * Creates an Express app that serves localized prerender output from the
 * start-time memory cache first, then falls back to Angular CommonEngine SSR.
 * HTML responses (prerender + SSR) inline warm `CONFIG` for client bootstrap.
 */
export function createSsrExpressApp(options: CreateSsrExpressAppOptions): SsrExpressAppHandle {
  const { apexDomains, bootstrap, serverDistFolder, shouldBypassStatic, otelApplicationId, cspThirdPartySources } =
    options;
  const browserDistFolder = resolveLocalizedBrowserDistFolder(serverDistFolder);
  const indexHtml = join(serverDistFolder, 'index.server.html');
  const app = express();
  const memoryStaticMiddleware = createMemoryStaticMiddleware({
    root: browserDistFolder,
    index: 'index.html',
    transformCachedFile: transformCachedFileWithRuntimeConfig,
  });
  // HTML (incl. directory index) is never served from disk: it needs runtime CONFIG and the per-response CSP nonce,
  // so disk-only HTML (STATIC_MEMORY_CACHE=false) falls through to SSR.
  const diskStaticMiddleware = express.static(browserDistFolder, {
    maxAge: 0,
    index: false,
    // No trailing-slash redirect for folders (e.g. `/docs` → `/docs/`): this app sees locale-stripped paths
    // behind the delegating server, so the redirect would drop the `/de` prefix and switch the language.
    // Folders without a warmed index are app routes: let SSR render them.
    redirect: false,
    setHeaders(res, filePath) {
      // Override serve-static defaults so HTML/stable URLs revalidate and hashed assets stay immutable.
      res.setHeader('Cache-Control', getStaticCacheControlHeader(filePath));
    },
  });
  const renderProviders: StaticProvider[] = options.renderProviders?.(browserDistFolder) ?? [];
  const commonEngine = new CommonEngine({
    allowedHosts: buildSsrAllowedHosts(apexDomains),
  });

  app.disable('x-powered-by');
  // First: the metrics scrape route (Basic auth) must win over static cache, SSR and its allowed-hosts check.
  registerOtelMetrics(app, { applicationId: otelApplicationId ?? DEFAULT_FRONTEND_OTEL_APPLICATION_ID });
  app.use(createSecurityHeadersMiddleware(undefined, { thirdPartySources: cspThirdPartySources }));
  registerRuntimeConfigEndpoint(app);

  for (const handler of options.requestHandlers?.(browserDistFolder) ?? []) {
    app.use(handler);
  }

  app.get('**', (req: Request, res: Response, next: NextFunction) => {
    if (shouldBypassStatic?.(req.path)) {
      return next();
    }

    return memoryStaticMiddleware(req, res, next);
  });

  // Disk fallback when STATIC_MEMORY_CACHE=false or a file was not warmed.
  app.get('**', (req: Request, res: Response, next: NextFunction) => {
    if (shouldBypassStatic?.(req.path) || isHtmlStaticPath(req.path)) {
      return next();
    }

    return diskStaticMiddleware(req, res, next);
  });

  app.get('**', (req: Request, res: Response, next: NextFunction) => {
    const { protocol, originalUrl, baseUrl, headers } = req;

    // A malformed Host would make the render URL invalid: answer 400 instead of a render error.
    if (!isValidHostHeader(headers.host)) {
      res.status(400).type('text/plain').send('Bad Request');

      return;
    }

    // Per request: pages set the response status on it (Angular's `RESPONSE_INIT`, e.g. 404 from a not-found page).
    const responseInit: ResponseInit = {};

    commonEngine
      .render({
        bootstrap,
        documentFilePath: indexHtml,
        url: `${protocol}://${headers.host}${originalUrl}`,
        publicPath: browserDistFolder,
        providers: [
          { provide: APP_BASE_HREF, useValue: baseUrl },
          { provide: RESPONSE_INIT, useValue: responseInit },
          ...renderProviders,
        ],
      })
      .then((html: string) =>
        sendHtmlStringWithRuntimeConfig(
          res,
          `ssr:${originalUrl}.html`,
          html,
          Date.now(),
          req,
          resolveRenderedStatus(responseInit),
        ),
      )
      .catch((err: unknown) => next(err));
  });

  // Plain-text errors without stack traces in every environment.
  app.use(createPlainTextErrorHandler());

  return {
    app,
    browserDistFolder,
    warmStaticCache: async () => {
      const stats = await warmStaticMemoryCache([browserDistFolder]);

      await warmRuntimeConfigCache();

      return stats;
    },
  };
}
