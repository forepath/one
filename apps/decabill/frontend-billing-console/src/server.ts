import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

import {
  createCachedStaticFile,
  createMemoryStaticMiddleware,
  createPlainTextErrorHandler,
  createSecurityHeadersMiddleware,
  getCachedStaticFile,
  getStaticCacheControlHeader,
  isHtmlStaticPath,
  isStaticMemoryCacheEnabled,
  registerOtelMetrics,
  registerRuntimeConfigEndpoint,
  resolveRequestPathWithinRoot,
  sendCachedStaticFile,
  sendIndexHtmlWithRuntimeConfig,
  warmRuntimeConfigCache,
  warmStaticMemoryCache,
} from '@forepath/shared/frontend/util-express-server';
import express from 'express';

const app = express();
const port = parseInt(process.env['PORT'] || '4202', 10);
// Loopback by default; container images set HOST=0.0.0.0.
const host = process.env['HOST']?.trim() || '127.0.0.1';

app.disable('x-powered-by');

// OTEL metrics first (kill switch: OTEL_ENABLED=true + OTEL_USERNAME/OTEL_PASSWORD): Basic-auth scrape route
// ahead of static/SPA handlers plus request counters by fixed route group.
registerOtelMetrics(app, { applicationId: 'decabill-billing-console' });
app.use(createSecurityHeadersMiddleware());
registerRuntimeConfigEndpoint(app);

function getBaseDistPath(): string {
  // Method 1: Use require.main.filename (CommonJS - most reliable)
  const mainModule = typeof require !== 'undefined' ? require.main : null;

  if (mainModule?.filename) {
    return resolve(dirname(mainModule.filename), 'browser');
  }

  // Method 2: Use process.argv[1] (path to the script being executed)
  if (process.argv[1]) {
    try {
      return resolve(dirname(process.argv[1]), 'browser');
    } catch (error) {
      console.warn('Failed to resolve path from process.argv[1]:', error);
    }
  }

  // Method 3: Use import.meta.url (ES modules)
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore - import.meta is available in ES modules but not in CommonJS
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - import.meta.url is available in ES modules
      const filePath = fileURLToPath(import.meta.url);

      return resolve(dirname(filePath), 'browser');
    }
  } catch {
    // import.meta not available (CommonJS)
  }

  // If all else fails, throw an error with helpful message
  throw new Error(
    'Unable to determine base dist path. ' +
      'The server script location could not be determined. ' +
      'Please ensure the server is run from the correct directory or set SERVER_BASE_PATH environment variable.',
  );
}

const baseDistPath = getBaseDistPath();
// Default locale - read from environment variable, fallback to 'en'
const DEFAULT_LOCALE = process.env['DEFAULT_LOCALE'] || 'en';

/**
 * Dynamically reads available locales from the build output directory
 * Returns an array of locale codes found in the browser directory
 */
function getAvailableLocales(): string[] {
  if (!existsSync(baseDistPath)) {
    console.warn(`Build directory not found: ${baseDistPath}`);

    return [DEFAULT_LOCALE];
  }

  try {
    const entries = readdirSync(baseDistPath);
    const locales = entries.filter((entry) => {
      const entryPath = join(baseDistPath, entry);

      // Only include directories (not files) as potential locales
      return statSync(entryPath).isDirectory();
    });

    if (locales.length === 0) {
      console.warn(`No locale directories found in ${baseDistPath}, using default locale`);

      return [DEFAULT_LOCALE];
    }

    console.log(`Found ${locales.length} locale(s): ${locales.join(', ')}`);

    return locales;
  } catch (error) {
    console.error(`Error reading locales from ${baseDistPath}:`, error);

    return [DEFAULT_LOCALE];
  }
}

// Available locales - dynamically read from build output
const AVAILABLE_LOCALES = getAvailableLocales();

/**
 * Determines the locale from the request
 * Checks URL path first (e.g., /en/..., /de/...), then Accept-Language header, then defaults to DEFAULT_LOCALE
 */
function getLocaleFromRequest(req: express.Request): string {
  // Check URL path for locale prefix (e.g., /en/..., /de/...); req.path never depends on the Host header.
  const pathSegments = req.path.split('/').filter(Boolean);

  if (pathSegments.length > 0 && AVAILABLE_LOCALES.includes(pathSegments[0])) {
    return pathSegments[0];
  }

  // Check Accept-Language header
  const acceptLanguage = req.headers['accept-language'];

  if (acceptLanguage) {
    for (const locale of AVAILABLE_LOCALES) {
      if (acceptLanguage.includes(locale)) {
        return locale;
      }
    }
  }

  // Default to configured default locale
  return DEFAULT_LOCALE;
}

function getLocaleFromPath(req: express.Request): string | undefined {
  // Check URL path for locale prefix (e.g., /en/..., /de/...)
  const pathSegments = req.path.split('/').filter(Boolean);

  if (pathSegments.length > 0 && AVAILABLE_LOCALES.includes(pathSegments[0])) {
    return pathSegments[0];
  }

  // Default to undefined
  return undefined;
}

/**
 * Gets the locale path, falling back to default if locale doesn't exist
 */
function getLocalePath(locale: string): string {
  const localePath = join(baseDistPath, locale);

  if (existsSync(localePath)) {
    return localePath;
  }

  console.warn(`Locale directory not found: ${localePath}, falling back to ${DEFAULT_LOCALE}`);

  return join(baseDistPath, DEFAULT_LOCALE);
}

/**
 * Splits a request path into its locale and the path below the locale build (root paths use the default locale).
 */
function splitLocalePath(requestPath: string): { locale: string; pathWithoutLocale: string } {
  const pathSegments = requestPath.split('/').filter(Boolean);

  if (pathSegments.length > 0 && AVAILABLE_LOCALES.includes(pathSegments[0])) {
    return { locale: pathSegments[0], pathWithoutLocale: '/' + pathSegments.slice(1).join('/') };
  }

  return { locale: DEFAULT_LOCALE, pathWithoutLocale: requestPath };
}

/**
 * Resolves a request path to a servable build file of the locale: contained in the locale root (no `..`, encoded
 * dots, backslashes or NUL) and served from the start-time memory cache. The disk is only consulted when the
 * memory cache is disabled (STATIC_MEMORY_CACHE=false).
 */
function resolveServableLocaleFile(locale: string, relativeRequestPath: string): string | null {
  const filePath = resolveRequestPathWithinRoot(getLocalePath(locale), relativeRequestPath);

  if (!filePath) {
    return null;
  }

  if (getCachedStaticFile(filePath)) {
    return filePath;
  }

  if (isStaticMemoryCacheEnabled() || !existsSync(filePath)) {
    return null;
  }

  return statSync(filePath).isFile() ? filePath : null;
}

function sendFileFromCacheOrDisk(res: express.Response, absolutePath: string, req?: express.Request): void {
  const cached = getCachedStaticFile(absolutePath);

  if (cached) {
    sendCachedStaticFile(res, cached, req);

    return;
  }

  const resolvedPath = resolve(absolutePath);
  // One descriptor for metadata and content so both describe the same file.
  const fd = openSync(resolvedPath, 'r');
  let diskCached: ReturnType<typeof createCachedStaticFile>;

  try {
    diskCached = createCachedStaticFile(resolvedPath, readFileSync(fd), fstatSync(fd).mtimeMs);
  } finally {
    closeSync(fd);
  }

  sendCachedStaticFile(res, diskCached, req);
}

const MONACO_ESM_PATH_MARKER = '/assets/monaco/esm/vs/';

/**
 * Path below the first Monaco ESM marker, or null. String search instead of an unanchored `.*` regex keeps the
 * check linear on long request paths that repeat the marker.
 */
function getMonacoEsmSubPath(requestPath: string): string | null {
  const markerIndex = requestPath.indexOf(MONACO_ESM_PATH_MARKER);

  return markerIndex === -1 ? null : requestPath.slice(markerIndex + MONACO_ESM_PATH_MARKER.length);
}

/** Same as `/\/assets\/monaco\/esm\/vs\/.*\.css$/`. */
function isMonacoCssPath(requestPath: string): boolean {
  return getMonacoEsmSubPath(requestPath)?.endsWith('.css') ?? false;
}

/** Same as `/\/assets\/monaco\/esm\/vs\/.*\/[^/]+$/`: a nested path whose last segment is non-empty. */
function isNestedMonacoFilePath(requestPath: string): boolean {
  const subPath = getMonacoEsmSubPath(requestPath);

  return subPath !== null && subPath.includes('/') && !subPath.endsWith('/');
}

function createDiskStaticMiddleware(root: string): express.RequestHandler {
  const serveStatic = express.static(root, {
    maxAge: 0,
    index: false,
    fallthrough: true,
    setHeaders(res, filePath) {
      // Own Cache-Control entirely (fingerprinted -> long/immutable; else revalidate).
      res.setHeader('Cache-Control', getStaticCacheControlHeader(filePath));
    },
  });

  // HTML needs runtime CONFIG and the per-response CSP nonce: never send it raw from disk.
  return (req, res, next) => (isHtmlStaticPath(req.path) ? next() : serveStatic(req, res, next));
}

// Middleware to handle Monaco Editor CSS imports as JavaScript modules
// Monaco Editor imports CSS files as modules (e.g., import './editor.css')
// Browsers don't support CSS imports, so we return a JS module that loads the CSS as a stylesheet
// This MUST be before static file serving to intercept CSS requests
app.use((req, res, next) => {
  // Check if this is a Monaco Editor CSS file request
  if (isMonacoCssPath(req.path)) {
    const fetchDest = req.headers['sec-fetch-dest'];
    const acceptHeader = String(req.headers['accept'] ?? '').toLowerCase();
    const expectsScript =
      fetchDest === 'script' ||
      fetchDest === 'worker' ||
      acceptHeader.includes('javascript') ||
      acceptHeader.includes('ecmascript') ||
      acceptHeader.includes('text/javascript') ||
      acceptHeader.includes('application/javascript');

    // Only rewrite to JS module if the browser expects a script/module response.
    // If this is a normal stylesheet request (e.g. <link rel="stylesheet">), serve the real CSS via static middleware.
    if (!expectsScript) {
      return next();
    }

    // Locale-prefixed paths drop the prefix for the lookup and the stylesheet href; root paths use the default locale.
    const { locale, pathWithoutLocale } = splitLocalePath(req.path);
    const cssFilePath = resolveServableLocaleFile(locale, pathWithoutLocale);

    if (!cssFilePath) {
      return next();
    }

    // Return a JavaScript module that dynamically loads the CSS as a stylesheet
    res.type('application/javascript');

    const safeHref = JSON.stringify(pathWithoutLocale);

    return res.send(
      `
// Dynamically load CSS file as stylesheet
const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = ${safeHref};
document.head.appendChild(link);
      `.trim(),
    );
  }

  return next();
});

// Serve static files for each locale from the start-time memory cache
for (const locale of AVAILABLE_LOCALES) {
  const localePath = getLocalePath(locale);

  app.use(
    `/${locale}`,
    createMemoryStaticMiddleware({
      root: localePath,
      index: false,
    }),
  );
  app.use(`/${locale}`, createDiskStaticMiddleware(localePath));
}

// Also serve from root for default locale (backward compatibility and direct access)
const defaultLocalePath = getLocalePath(DEFAULT_LOCALE);

app.use(
  createMemoryStaticMiddleware({
    root: defaultLocalePath,
    index: false,
  }),
);
app.use(createDiskStaticMiddleware(defaultLocalePath));

// Never publish source maps
app.get(/\.map$/i, (_req, res) => {
  res.status(404).end();
});

// Middleware to handle extensionless Monaco Editor JavaScript imports
// Monaco Editor uses relative imports without .js extensions, but browsers require them
// This must be after static file serving but before the Angular router catch-all
app.use((req, res, next) => {
  // Check if this is a Monaco Editor file request without extension
  // Match both locale-prefixed paths (/en/assets/monaco/...) and root paths (/assets/monaco/...)
  if (isNestedMonacoFilePath(req.path) && !req.path.endsWith('.js') && !req.path.endsWith('.css')) {
    // Locale-prefixed or root path; the `.js` file must resolve inside the locale build (no traversal).
    const { locale, pathWithoutLocale } = splitLocalePath(req.path);
    const filePath = resolveServableLocaleFile(locale, `${pathWithoutLocale}.js`);

    if (filePath) {
      return sendFileFromCacheOrDisk(res, filePath, req);
    }
  }

  next();
});

// Handle Angular SPA routing - serve index.html for all routes
// This must be after static file serving and Monaco extension middleware
app.get('*', (req, res, next) => {
  const locale = getLocaleFromRequest(req);
  const localePath = getLocalePath(locale);
  const indexPath = join(localePath, 'index.html');

  if (!getCachedStaticFile(indexPath) && !existsSync(indexPath)) {
    console.error(`Index file not found: ${indexPath}`);
    res.status(404).send('Locale build not found. Please build the application first.');

    return;
  }

  if (!getLocaleFromPath(req)) {
    res.redirect(302, `/${locale}${req.url}`);

    return;
  }

  sendIndexHtmlWithRuntimeConfig(res, indexPath, req).catch(next);
});

// Plain-text errors without stack traces in every environment (malformed URLs, unreadable files, …).
app.use(createPlainTextErrorHandler());

warmStaticMemoryCache([baseDistPath])
  .then(async () => {
    await warmRuntimeConfigCache();
    app.listen(port, host, () => {
      console.log(`🚀 Express server running on http://${host}:${port}`);
      console.log(`📦 Serving files from: ${baseDistPath}`);
      console.log(`🌐 Available locales: ${AVAILABLE_LOCALES.join(', ')}`);
      console.log(`🌍 Default locale: ${DEFAULT_LOCALE}`);
    });
  })
  .catch((error: unknown) => {
    console.error('Failed to warm static memory cache:', error);
    process.exit(1);
  });
