import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { StaticProvider } from '@angular/core';
import {
  createDocsSsrPageIndex,
  DOCS_PAGE_LOCALES,
  DOCS_SSR_PAGE_INDEX,
  type DocsSsrPageIndex,
} from '@forepath/shared/frontend/util-docs-parser';
import {
  type DocsPageLocalesManifest,
  parseDocsPageLocalesManifest,
  resolveDocsFallbackLocale,
} from '@forepath/shared/frontend/util-docs-parser/markdown';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Generated docs data of a docs build, relative to the locale's browser dist folder. */
export const DOCS_ASSETS_RELATIVE_PATH = join('assets', 'docs');
/** Page locale manifest (`{ sourceLocale, locales, pages }`), relative to the locale's browser dist folder. */
export const DOCS_PAGE_LOCALES_RELATIVE_PATH = join(DOCS_ASSETS_RELATIVE_PATH, 'pages.json');

type DocsLogger = Pick<Console, 'warn'>;

/**
 * Reads the page locale manifest of a docs build. Never throws: a missing or broken file yields `null` (no
 * fallback redirects, hreflang for every build locale).
 */
export function loadDocsPageLocales(
  browserDistFolder: string,
  logger: DocsLogger = console,
): DocsPageLocalesManifest | null {
  const manifestPath = join(browserDistFolder, DOCS_PAGE_LOCALES_RELATIVE_PATH);

  if (!existsSync(manifestPath)) {
    logger.warn(`Docs page locales not found at ${manifestPath}; untranslated pages are not redirected`);

    return null;
  }

  try {
    const manifest = parseDocsPageLocalesManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));

    if (!manifest) {
      logger.warn(`Docs page locales ${manifestPath} are malformed; untranslated pages are not redirected`);
    }

    return manifest;
  } catch (error: unknown) {
    logger.warn(
      `Failed to read docs page locales ${manifestPath}:`,
      error instanceof Error ? error.message : String(error),
    );

    return null;
  }
}

/**
 * Content locale of a docs SSR bundle: the name of its `browser/<locale>` folder when the build generated data for
 * it, else the manifest's source locale (non-localized development builds).
 */
export function resolveDocsBundleLocale(
  browserDistFolder: string,
  manifest: DocsPageLocalesManifest | null,
): string | null {
  const folderLocale = basename(browserDistFolder).toLowerCase();

  if (manifest?.locales.includes(folderLocale)) {
    return folderLocale;
  }

  return manifest?.sourceLocale ?? null;
}

/**
 * Reads the page titles and summaries for SSR from the locale's search index (`assets/docs/<locale>/index.json`).
 * Never throws: a missing or broken index yields an empty map (pages then render without page-specific metadata).
 */
export function loadDocsSsrPageIndex(
  browserDistFolder: string,
  logger: DocsLogger = console,
  manifest: DocsPageLocalesManifest | null = loadDocsPageLocales(browserDistFolder, logger),
): DocsSsrPageIndex {
  const locale = resolveDocsBundleLocale(browserDistFolder, manifest);
  const indexPath = join(browserDistFolder, DOCS_ASSETS_RELATIVE_PATH, locale ?? '', 'index.json');

  if (!locale || !existsSync(indexPath)) {
    logger.warn(`Docs index not found at ${indexPath}; SSR pages render without page metadata`);

    return new Map();
  }

  try {
    return createDocsSsrPageIndex(JSON.parse(readFileSync(indexPath, 'utf8')));
  } catch (error: unknown) {
    logger.warn(`Failed to read docs index ${indexPath}:`, error instanceof Error ? error.message : String(error));

    return new Map();
  }
}

/** SSR providers of a docs app: the locale's page index and the page locale manifest from the build output. */
export function createDocsRenderProviders(browserDistFolder: string): StaticProvider[] {
  const manifest = loadDocsPageLocales(browserDistFolder);

  return [
    { provide: DOCS_SSR_PAGE_INDEX, useValue: loadDocsSsrPageIndex(browserDistFolder, console, manifest) },
    { provide: DOCS_PAGE_LOCALES, useValue: manifest },
  ];
}

/**
 * Redirects requests for docs pages without content in the bundle's locale to the source-locale URL
 * (`/de/docs/x` → `302 /en/docs/x`; the delegating server has already stripped the locale prefix). The target is
 * built from the manifest entry only, never from request input. Everything else passes through.
 */
export function createDocsFallbackRedirect(browserDistFolder: string): RequestHandler {
  const manifest = loadDocsPageLocales(browserDistFolder);
  const locale = resolveDocsBundleLocale(browserDistFolder, manifest);

  return (req: Request, res: Response, next: NextFunction) => {
    if (!manifest || !locale || (req.method !== 'GET' && req.method !== 'HEAD')) {
      return next();
    }

    const path = req.path.replace(/\/+$/, '') || '/';
    const fallbackLocale = Object.prototype.hasOwnProperty.call(manifest.pages, path)
      ? resolveDocsFallbackLocale(manifest, path, locale)
      : null;

    if (!fallbackLocale) {
      return next();
    }

    res.setHeader('Cache-Control', 'no-cache');
    res.redirect(302, `/${fallbackLocale}${path}`);
  };
}
