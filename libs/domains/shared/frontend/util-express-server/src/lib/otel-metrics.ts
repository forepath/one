import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  httpStatusClass,
  incrementCounter,
  isOtelEffectivelyEnabled,
  isOtelMetricsRequestPath,
  normalizeOtelRequestPath,
  recordHistogram,
  resolveOtelRuntimeConfig,
  serveOtelMetricsRequest,
  startOtelMetricsSdk,
  type OtelRuntimeConfig,
} from '@forepath/shared/shared/util-otel-core';

import { resolveOtelRouteGroup } from './otel-route-group';

export const FRONTEND_METER_NAME = 'forepath.frontend';
export const FRONTEND_HTTP_REQUESTS_COUNTER = 'frontend.http.requests';
export const FRONTEND_HTTP_DURATION_HISTOGRAM = 'frontend.http.request.duration_ms';

const KNOWN_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
// Symbol.for so the delegating front and the locale SSR apps (separate bundles) record a request only once.
const RECORDED_KEY = Symbol.for('forepath.frontend.otel.recorded');

export interface FrontendOtelOptions {
  /** Fallback service name when `OTEL_SERVICE_NAME` is unset (e.g. `decabill-landingpage`). */
  applicationId: string;
  env?: NodeJS.ProcessEnv;
  /** Host/process metrics; default true. */
  hostMetrics?: boolean;
}

/** Node `http` request handler: returns true when the request was fully handled (metrics scrape). */
export type FrontendOtelRequestHandler = (req: IncomingMessage, res: ServerResponse) => boolean;

export function normalizeOtelHttpMethod(method: string | undefined): string {
  const upper = (method ?? '').toUpperCase();

  return KNOWN_METHODS.has(upper) ? upper : 'other';
}

function trackRequest(req: IncomingMessage, res: ServerResponse): void {
  const holder = req as unknown as Record<symbol, boolean | undefined>;

  if (holder[RECORDED_KEY]) {
    return;
  }

  holder[RECORDED_KEY] = true;

  const startedAt = process.hrtime.bigint();
  const method = normalizeOtelHttpMethod(req.method);
  // Captured before handlers rewrite req.url (the delegating front strips the locale prefix).
  const pathname = normalizeOtelRequestPath(req.url);
  let recorded = false;
  const record = (): void => {
    if (recorded) {
      return;
    }

    recorded = true;

    const statusCode = res.headersSent || res.writableEnded ? res.statusCode : 0;
    const attrs = {
      route_group: resolveOtelRouteGroup(res, pathname, statusCode),
      status_class: statusCode ? httpStatusClass(statusCode) : 'none',
      method,
    };
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;

    try {
      incrementCounter(FRONTEND_METER_NAME, FRONTEND_HTTP_REQUESTS_COUNTER, attrs);
      recordHistogram(FRONTEND_METER_NAME, FRONTEND_HTTP_DURATION_HISTOGRAM, durationMs, attrs);
    } catch {
      // fail-open: metrics must never break serving
    }
  };

  res.once('finish', record);
  res.once('close', record);
}

/**
 * Creates the OTEL request handler for a frontend server, or `null` when the kill switch is off
 * (`OTEL_ENABLED=true` plus non-empty `OTEL_USERNAME`/`OTEL_PASSWORD`). When enabled it starts the
 * metrics-only SDK (Prometheus + optional OTLP push, host metrics, `otel_enabled` gauge) once per process.
 *
 * The handler answers `OTEL_METRICS_PATH` itself (HTTP Basic auth, never static/SSR/locale handling) and
 * records `frontend.http.requests` + `frontend.http.request.duration_ms` for every other request.
 */
export function createFrontendOtelRequestHandler(options: FrontendOtelOptions): FrontendOtelRequestHandler | null {
  const env = options.env ?? process.env;
  const config: OtelRuntimeConfig = resolveOtelRuntimeConfig(env, options.applicationId);

  if (!isOtelEffectivelyEnabled(config)) {
    return null;
  }

  if (startOtelMetricsSdk(config, { env, hostMetrics: options.hostMetrics })) {
    console.log(
      `OpenTelemetry enabled: metricsPath=${config.metricsPath}, serviceName=${config.serviceName}, otlp=${
        config.otlpEndpoint ? 'enabled' : 'disabled'
      }`,
    );
  }

  const credentials = { username: config.username, password: config.password };

  return (req, res) => {
    if (isOtelMetricsRequestPath(req.url, config.metricsPath)) {
      serveOtelMetricsRequest(req, res, credentials);

      return true;
    }

    trackRequest(req, res);

    return false;
  };
}

type ExpressLikeUseApp = {
  use(handler: (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void): unknown;
};

export interface OtelMetricsRegistration {
  enabled: boolean;
  metricsPath?: string;
}

/**
 * Registers OTEL metrics on an Express app. Call it first, before security headers, static and SSR handlers,
 * so the scrape route is never served from the static cache or rendered by SSR (no SSR allowed-hosts check).
 * No-op when OTEL is disabled: the metrics path then falls through to the normal handlers.
 */
export function registerOtelMetrics(app: ExpressLikeUseApp, options: FrontendOtelOptions): OtelMetricsRegistration {
  const handler = createFrontendOtelRequestHandler(options);

  if (!handler) {
    return { enabled: false };
  }

  app.use((req, res, next) => {
    if (handler(req, res)) {
      return;
    }

    next();
  });

  return {
    enabled: true,
    metricsPath: resolveOtelRuntimeConfig(options.env ?? process.env, options.applicationId).metricsPath,
  };
}
