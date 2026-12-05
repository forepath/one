import { isOtelBasicAuthAuthorized, OTEL_BASIC_AUTH_CHALLENGE } from '@forepath/shared/shared/util-otel-core';
import type { NextFunction, Request, Response } from 'express';

import type { OtelAuthCredentials } from './otel-runtime.config';

function sendUnauthorized(res: Response): void {
  res.setHeader('WWW-Authenticate', OTEL_BASIC_AUTH_CHALLENGE);
  res.status(401).send('Authentication required');
}

/**
 * HTTP Basic authentication for the OpenTelemetry Prometheus metrics endpoint.
 */
export function createOtelBasicAuthMiddleware(
  credentials: OtelAuthCredentials,
): (req: Request, res: Response, next: NextFunction) => void {
  const expected = { username: credentials.username, password: credentials.password };

  return (req, res, next) => {
    if (!isOtelBasicAuthAuthorized(req.headers.authorization, expected)) {
      sendUnauthorized(res);

      return;
    }

    next();
  };
}
