import type { NextFunction, Request, Response } from 'express';

import './express-request-augmentation';
import { readMcpPathTenantId } from './mcp-request-path';
import { TENANT_ID_HEADER, parseConfiguredTenants, resolveTenantIdFromHeader } from './tenant-id.config';
import { runWithTenantId } from './tenant-id.storage';
import { isTenantMiddlewareExcludedPath } from './tenant-middleware-excluded-path';

function readIncomingTenantId(req: Request): string | undefined {
  const raw = req.headers[TENANT_ID_HEADER];
  const value = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : undefined;
  // MCP clients usually cannot send custom headers: the endpoint also takes the tenant as path segment.
  const pathTenant = readMcpPathTenantId(req.originalUrl ?? req.url ?? '');

  if (pathTenant) {
    return value?.trim() && value.trim() !== pathTenant
      ? undefined
      : resolveTenantIdFromHeader(pathTenant, parseConfiguredTenants());
  }

  return resolveTenantIdFromHeader(value, parseConfiguredTenants());
}

/**
 * - Reads `X-Tenant` header (defaults to `default` when missing/blank, unless disabled).
 * - `/api/mcp/{tenant}` takes the tenant from the path (a different `X-Tenant` header is rejected).
 * - Rejects unknown or malformed tenant ids with `400`.
 * - Skips health, webhook, and Bull Board paths (no tenant header expected).
 * - Sets `req.tenantId` and binds AsyncLocalStorage for `getTenantId()` during the request.
 *
 * Install after correlation middleware on billing HTTP apps.
 */
export function createTenantIdMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'OPTIONS') {
      next();

      return;
    }

    const requestPath = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';

    if (isTenantMiddlewareExcludedPath(requestPath)) {
      next();

      return;
    }

    const tenantId = readIncomingTenantId(req);

    if (!tenantId) {
      res.status(400).json({ message: 'Invalid or unknown tenant' });

      return;
    }

    req.tenantId = tenantId;
    runWithTenantId(tenantId, () => next());
  };
}
