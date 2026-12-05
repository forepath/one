import { recordSharedCounter } from '@forepath/shared/backend/util-otel/metrics';
import {
  isProductionLikeEnvironment,
  isUnsafeHttpMethod,
  parseOriginAllowlist,
  stripTrailingSlashes,
} from '@forepath/shared/backend/util-security';
import { ForbiddenException, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { getAuthenticationMethod } from './authentication-method';
import { isBullBoardRequestPath } from './bull-board-request-path';
import { isOtelMetricsRequestPath } from './otel-metrics-request-path';

/**
 * SAML Assertion Consumer Service: the IdP's auto-submitted form POST is cross-site by design (Origin is the IdP or
 * `null`). The endpoint authenticates the message itself (XML signature, InResponseTo bound to an outstanding request,
 * single-use RelayState) and login CSRF is prevented by the PKCE-bound code exchange, so the Origin check is skipped
 * for exactly this route when SAML is the active method.
 */
function isSamlAssertionConsumerServicePost(req: Request, requestPath: string): boolean {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return false;
  }

  const path = stripTrailingSlashes(requestPath);

  if (path !== '/api/auth/saml/acs' && path !== '/auth/saml/acs') {
    return false;
  }

  try {
    return getAuthenticationMethod() === 'saml';
  } catch {
    return false;
  }
}

/**
 * In production-like runs (anything but an explicit `NODE_ENV=development` / `test`, including an unset `NODE_ENV`),
 * always enforce. In development / test, enforce only when `CORS_ORIGIN` is set so local dev can run without listing
 * origins twice.
 */
function isOriginAllowlistEnforced(): boolean {
  if (isProductionLikeEnvironment()) {
    return true;
  }

  return Boolean(process.env.CORS_ORIGIN?.trim());
}

/**
 * Defense-in-depth for bearer-token APIs: reject browser-originated mutation requests from unexpected origins.
 *
 * Notes:
 * - Only checks when the browser sends an `Origin` header (non-browser clients often do not).
 * - Only applies to unsafe methods (everything except GET / HEAD / OPTIONS).
 * - Allowlist is derived from `CORS_ORIGIN` (comma-separated), parsed with the shared `parseOriginAllowlist`
 *   (trimmed, lowercased, trailing slashes removed).
 * - Literal `*` in `CORS_ORIGIN` allows any origin for this check.
 */
export function createOriginAllowlistMiddleware(
  logger: Logger,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, _res, next) => {
    const requestPath = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';

    if (
      isBullBoardRequestPath(requestPath) ||
      isOtelMetricsRequestPath(requestPath) ||
      isSamlAssertionConsumerServicePost(req, requestPath)
    ) {
      next();

      return;
    }

    if (!isOriginAllowlistEnforced()) {
      next();

      return;
    }

    if (!isUnsafeHttpMethod(req.method)) {
      next();

      return;
    }

    const originHeader = req.headers.origin;

    if (!originHeader || typeof originHeader !== 'string') {
      next();

      return;
    }

    const allowlist = parseOriginAllowlist(process.env.CORS_ORIGIN);

    if (allowlist.includes('*')) {
      next();

      return;
    }

    const normalizedOrigin = stripTrailingSlashes(originHeader.trim().toLowerCase());

    if (allowlist.length === 0) {
      logger.warn(`Rejecting request with Origin=${originHeader} because CORS_ORIGIN is not configured`);
      recordSharedCounter('origin_allowlist.rejected_total');
      next(new ForbiddenException('Origin not allowed'));

      return;
    }

    if (allowlist.includes(normalizedOrigin)) {
      next();

      return;
    }

    logger.warn(`Rejecting request with Origin=${originHeader} (not in allowlist)`);
    recordSharedCounter('origin_allowlist.rejected_total');
    next(new ForbiddenException('Origin not allowed'));
  };
}
