import type { NextFunction, Request, Response } from 'express';

import { stripTrailingSlashes } from './cors';
import { isProductionLikeEnvironment } from './environment';

export interface ApiSecurityHeadersOptions {
  /** Send `Strict-Transport-Security`. Default: production-like environments only. */
  hsts?: boolean;
  /** HSTS `max-age` in seconds (default one year). */
  hstsMaxAgeSeconds?: number;
  /**
   * Path prefixes that render HTML for browsers (e.g. Bull Board, OAuth consent / callback pages). They get a CSP
   * that allows their own scripts and styles instead of the API's `default-src 'none'`.
   */
  htmlPathPrefixes?: string[];
  /** Like {@link htmlPathPrefixes}, for HTML routes with path parameters (matched against the path without query). */
  htmlPathPatterns?: RegExp[];
}

const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const HTML_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/**
 * Security headers for JSON APIs. The defaults block every browser-side use of API responses except `fetch` /
 * XHR: nothing can be framed, rendered as a document with active content, or sniffed into another type.
 * The `X-Powered-By` header is removed (call {@link disableExpressFingerprinting} once as well).
 */
export function createApiSecurityHeadersMiddleware(
  options: ApiSecurityHeadersOptions = {},
): (req: Request, res: Response, next: NextFunction) => void {
  const hsts = options.hsts ?? isProductionLikeEnvironment();
  const hstsValue = `max-age=${options.hstsMaxAgeSeconds ?? 31_536_000}; includeSubDomains`;
  const htmlPrefixes = (options.htmlPathPrefixes ?? []).filter((prefix) => prefix.length > 0);
  const htmlPatterns = options.htmlPathPatterns ?? [];

  return (req, res, next) => {
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';
    const isHtml =
      htmlPrefixes.some((prefix) => path === prefix || path.startsWith(`${stripTrailingSlashes(prefix)}/`)) ||
      htmlPatterns.some((pattern) => pattern.test(path));

    res.removeHeader('X-Powered-By');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Content-Security-Policy', isHtml ? HTML_CSP : API_CSP);

    if (hsts) {
      res.setHeader('Strict-Transport-Security', hstsValue);
    }

    next();
  };
}

/** Disables Express' `X-Powered-By: Express` header on the underlying Express instance. */
export function disableExpressFingerprinting(expressApp: { disable(setting: string): unknown }): void {
  expressApp.disable('x-powered-by');
}
