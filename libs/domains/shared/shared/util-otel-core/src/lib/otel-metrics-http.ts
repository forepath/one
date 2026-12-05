import type { IncomingMessage, ServerResponse } from 'node:http';

import { isOtelBasicAuthAuthorized, OTEL_BASIC_AUTH_CHALLENGE } from './otel-basic-auth';
import { getPrometheusExporter } from './otel-metrics-sdk';
import type { OtelAuthCredentials } from './otel-runtime.config';

/** Request path without query string or trailing slash (root stays `/`). */
export function normalizeOtelRequestPath(url: string | undefined): string {
  const path = (url ?? '/').split('?')[0].split('#')[0] || '/';

  return path.length > 1 ? stripTrailingSlashes(path) : path;
}

export function isOtelMetricsRequestPath(url: string | undefined, metricsPath: string): boolean {
  return normalizeOtelRequestPath(url) === normalizeOtelRequestPath(metricsPath);
}

/**
 * Framework-agnostic metrics scrape handler (plain `node:http` or Express): enforces HTTP Basic auth
 * (constant-time compare) and serves the Prometheus text exposition. 401 without valid credentials,
 * 404 when no exporter is running.
 */
export function serveOtelMetricsRequest(
  req: IncomingMessage,
  res: ServerResponse,
  credentials: OtelAuthCredentials,
): void {
  if (!isOtelBasicAuthAuthorized(req.headers.authorization, credentials)) {
    res.statusCode = 401;
    res.setHeader('WWW-Authenticate', OTEL_BASIC_AUTH_CHALLENGE);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Authentication required');

    return;
  }

  const exporter = getPrometheusExporter();

  if (!exporter) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not Found');

    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  exporter.getMetricsRequestHandler(req, res);
}

/**
 * `value` without trailing `/` characters. A loop instead of `/\/+$/`, which backtracks quadratically on untrusted input
 * with many slashes (request paths).
 */
function stripTrailingSlashes(value: string): string {
  let end = value.length;

  while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
    end--;
  }

  return value.slice(0, end);
}
