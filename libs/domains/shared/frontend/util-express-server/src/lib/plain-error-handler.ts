import { STATUS_CODES } from 'node:http';

import type { ErrorRequestHandler } from 'express';

/** Host header: DNS name / IPv4 or bracketed IPv6, optional port. Anything else is rejected before URL building. */
const VALID_HOST_HEADER = /^(?:[A-Za-z0-9_.-]+|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/;

export function isValidHostHeader(host: string | undefined): boolean {
  return typeof host === 'string' && host.length > 0 && host.length <= 255 && VALID_HOST_HEADER.test(host);
}

function resolveErrorStatus(error: unknown): number {
  if (error && typeof error === 'object') {
    const candidate =
      (error as { status?: unknown; statusCode?: unknown }).status ??
      (error as { status?: unknown; statusCode?: unknown }).statusCode;

    if (typeof candidate === 'number' && candidate >= 400 && candidate < 600) {
      return candidate;
    }
  }

  return 500;
}

/**
 * Last Express error handler of the frontend servers: answers with a plain-text status line and never exposes a
 * stack trace (the default Express handler prints stacks whenever NODE_ENV is not `production`).
 * Client errors (4xx, e.g. malformed URLs / hosts) are logged as one line; server errors with the error itself.
 */
export function createPlainTextErrorHandler(logger: Pick<Console, 'error' | 'warn'> = console): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    const status = resolveErrorStatus(error);
    const message = error instanceof Error ? error.message : String(error);

    if (status < 500) {
      logger.warn(`Request rejected (${status}): ${message}`);
    } else {
      logger.error('Request failed:', error);
    }

    if (res.headersSent) {
      res.end();

      return;
    }

    const text = STATUS_CODES[status] ?? (status < 500 ? 'Bad Request' : 'Internal Server Error');

    res.status(status).type('text/plain').send(text);
  };
}
