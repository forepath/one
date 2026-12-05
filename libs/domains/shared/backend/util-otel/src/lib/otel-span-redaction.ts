import { redactQueryString, redactUrl } from '@forepath/shared/shared/util-security';
import type { NodeSDK } from '@opentelemetry/sdk-node';

type SpanExporter = NonNullable<NonNullable<ConstructorParameters<typeof NodeSDK>[0]>['traceExporter']>;
type ExportedSpan = Parameters<SpanExporter['export']>[0][number];
type ExportResultCallback = Parameters<SpanExporter['export']>[1];

/** Attributes holding a full URL (scheme, host, path, query): query values and userinfo are redacted. */
const FULL_URL_ATTRIBUTES = ['url.full', 'http.url'] as const;
/** Attributes holding a path with an optional query (`/a?b=c`). */
const TARGET_ATTRIBUTES = ['http.target'] as const;
/** Attributes holding only the query string (without `?`). */
const QUERY_ATTRIBUTES = ['url.query'] as const;

/**
 * Redacts query parameter values (tokens, signed download links, OAuth codes, e-mail addresses …) in the URL
 * attributes the HTTP / undici instrumentations record. Parameter names are kept for debugging. Mutates and returns
 * the given attribute map.
 */
export function redactUrlSpanAttributes(attributes: Record<string, unknown>): Record<string, unknown> {
  for (const key of [...FULL_URL_ATTRIBUTES, ...TARGET_ATTRIBUTES]) {
    const value = attributes[key];

    if (typeof value === 'string' && value.length > 0) {
      attributes[key] = redactUrl(value);
    }
  }

  for (const key of QUERY_ATTRIBUTES) {
    const value = attributes[key];

    if (typeof value === 'string' && value.length > 0) {
      attributes[key] = redactQueryString(value);
    }
  }

  return attributes;
}

/**
 * Span exporter decorator that redacts URL query values of every span before it leaves the process (applies to the
 * spans of the http, undici and every other instrumentation). Exported spans are ended and only read by the exporter,
 * so their attribute maps are redacted in place.
 */
export class RedactingSpanExporter implements SpanExporter {
  constructor(private readonly delegate: SpanExporter) {}

  export(spans: ExportedSpan[], resultCallback: ExportResultCallback): void {
    for (const span of spans) {
      redactUrlSpanAttributes(span.attributes as Record<string, unknown>);
    }

    this.delegate.export(spans, resultCallback);
  }

  shutdown(): Promise<void> {
    return this.delegate.shutdown();
  }

  forceFlush(): Promise<void> {
    return this.delegate.forceFlush ? this.delegate.forceFlush() : Promise.resolve();
  }
}

/**
 * Normalized request path for the incoming-request ignore list: query and fragment removed, trailing slashes dropped
 * (`/` stays `/`).
 */
export function normalizeRequestPathname(url: string | undefined): string {
  const path = (url ?? '').split(/[?#]/)[0] ?? '';
  const trimmed = stripTrailingSlashes(path);

  return trimmed.length > 0 ? trimmed : '/';
}

/**
 * `true` for the health and metrics endpoints, compared on the exact normalized pathname (a substring match would
 * also hide routes such as `/api/clients/health-report` from traces).
 */
export function isIgnoredIncomingRequestPath(url: string | undefined, metricsPath: string): boolean {
  const pathname = normalizeRequestPathname(url);

  return pathname === '/health' || pathname === '/api/health' || pathname === normalizeRequestPathname(metricsPath);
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
