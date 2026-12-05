import { ArgumentsHost, BadRequestException, ForbiddenException, HttpException, Logger } from '@nestjs/common';

import { runWithCorrelationId } from './correlation-id.storage';
import { INTERNAL_SERVER_ERROR_BODY, SafeExceptionFilter } from './safe-exception.filter';

function createResponse(headersSent = false) {
  const res = {
    headersSent,
    writableEnded: false,
    status: jest.fn(),
    json: jest.fn(),
    end: jest.fn(),
  };

  res.status.mockReturnValue(res);

  return res;
}

function createHost(res: ReturnType<typeof createResponse>, req: Record<string, unknown> = {}, type = 'http') {
  return {
    getType: () => type,
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({ method: 'GET', originalUrl: '/api/things?token=secret', ...req }),
    }),
  } as unknown as ArgumentsHost;
}

describe('SafeExceptionFilter', () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('sends HttpException responses unchanged', () => {
    const res = createResponse();
    const exception = new BadRequestException(['name must be a string']);

    new SafeExceptionFilter().catch(exception, createHost(res));

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(exception.getResponse());
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('wraps string HttpException responses like Nest does', () => {
    const res = createResponse();

    new SafeExceptionFilter().catch(new HttpException('Gone', 410), createHost(res));

    expect(res.status).toHaveBeenCalledWith(410);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 410, message: 'Gone' });
  });

  it('keeps custom HttpException bodies (error codes)', () => {
    const res = createResponse();

    new SafeExceptionFilter().catch(
      new ForbiddenException({ statusCode: 403, code: 'CSRF_INVALID', message: 'CSRF token invalid' }),
      createHost(res),
    );

    expect(res.json).toHaveBeenCalledWith({ statusCode: 403, code: 'CSRF_INVALID', message: 'CSRF token invalid' });
  });

  it('hides non-HttpException errors behind a generic 500 and logs them with the correlation id', () => {
    const res = createResponse();
    const error = new Error('duplicate key value violates unique constraint "users_email_key"');

    new SafeExceptionFilter().catch(error, createHost(res, { correlationId: 'corr-1' }));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ ...INTERNAL_SERVER_ERROR_BODY });
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('duplicate key');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, stack] = errorSpy.mock.calls[0];

    expect(message).toContain('corr=corr-1');
    expect(message).toContain('GET /api/things');
    expect(message).not.toContain('secret');
    expect(stack).toBe(error.stack);
  });

  it('falls back to the async-local correlation id', () => {
    const res = createResponse();

    runWithCorrelationId('corr-als', () => {
      new SafeExceptionFilter().catch(new Error('boom'), createHost(res));
    });

    expect(errorSpy.mock.calls[0][0]).toContain('corr=corr-als');
  });

  it('does not treat error objects with a statusCode but without expose as client errors', () => {
    const res = createResponse();
    const axiosLike = Object.assign(new Error('Request failed with status code 404'), {
      statusCode: 404,
      config: { headers: { Authorization: 'Bearer abc' } },
    });

    new SafeExceptionFilter().catch(axiosLike, createHost(res));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ ...INTERNAL_SERVER_ERROR_BODY });
  });

  it('passes exposable 4xx middleware errors (body-parser) through', () => {
    const res = createResponse();
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      expose: true,
    });

    new SafeExceptionFilter().catch(tooLarge, createHost(res));

    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 413, message: 'request entity too large' });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('never exposes 5xx middleware errors even when marked exposable', () => {
    const res = createResponse();
    const err = Object.assign(new Error('internal detail'), { status: 503, expose: true });

    new SafeExceptionFilter().catch(err, createHost(res));

    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('only ends the response when headers were already sent', () => {
    const res = createResponse(true);

    new SafeExceptionFilter().catch(new Error('late'), createHost(res));

    expect(res.status).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalled();
  });

  it('rethrows for non-HTTP contexts', () => {
    const res = createResponse();
    const error = new Error('ws');

    expect(() => new SafeExceptionFilter().catch(error, createHost(res, {}, 'ws'))).toThrow(error);
  });
});
