import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

import './express-request-augmentation';
import { getCorrelationId } from './correlation-id.storage';
import { redactSecretsInString, sanitizeRequestUrlForLog } from './sanitize-request-log';

export const INTERNAL_SERVER_ERROR_BODY = Object.freeze({
  statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
  message: 'Internal server error',
});

interface ExposableHttpError {
  status?: unknown;
  statusCode?: unknown;
  expose?: unknown;
  message?: unknown;
}

/**
 * `http-errors` style client errors raised by Express middleware (body-parser: 400 malformed JSON, 413 payload too
 * large, 415 unsupported charset). They carry a numeric 4xx status and `expose: true`; their message is meant for
 * clients and contains no internals.
 */
function readExposableClientError(exception: unknown): { statusCode: number; message: string } | null {
  if (!exception || typeof exception !== 'object') {
    return null;
  }

  const candidate = exception as ExposableHttpError;
  const status = typeof candidate.statusCode === 'number' ? candidate.statusCode : candidate.status;

  if (typeof status !== 'number' || status < 400 || status > 499 || candidate.expose !== true) {
    return null;
  }

  return { statusCode: status, message: typeof candidate.message === 'string' ? candidate.message : 'Bad request' };
}

/**
 * Global HTTP exception filter: `HttpException` responses are sent exactly as Nest would send them; every other error
 * becomes `{ statusCode: 500, message: 'Internal server error' }` and is logged with the correlation id, so database,
 * HTTP client or library errors (and their stack traces) never reach clients. Controller- or method-scoped filters
 * (for example the OpenAI-compatible error format) still take precedence. Nest does not apply global filters to
 * WebSocket gateways, so they keep their own error handling.
 */
@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      throw exception;
    }

    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      this.send(res, status, typeof body === 'object' && body !== null ? body : { statusCode: status, message: body });

      return;
    }

    const clientError = readExposableClientError(exception);

    if (clientError) {
      this.send(res, clientError.statusCode, clientError);

      return;
    }

    const correlationId = req?.correlationId ?? getCorrelationId();
    const path = sanitizeRequestUrlForLog(req?.originalUrl ?? req?.url);
    const summary = redactSecretsInString(
      `Unhandled error on ${req?.method ?? '?'} ${path} corr=${correlationId ?? 'none'}: ${
        exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception)
      }`,
    );

    this.logger.error(summary, exception instanceof Error ? exception.stack : undefined);
    this.send(res, HttpStatus.INTERNAL_SERVER_ERROR, { ...INTERNAL_SERVER_ERROR_BODY });
  }

  private send(res: Response, status: number, body: object): void {
    if (res.headersSent) {
      if (!res.writableEnded) {
        res.end();
      }

      return;
    }

    res.status(status).json(body);
  }
}
