import type { NextFunction, Request, Response } from 'express';

import { createApiSecurityHeadersMiddleware, disableExpressFingerprinting } from './security-headers';

function run(middleware: ReturnType<typeof createApiSecurityHeadersMiddleware>, url: string) {
  const headers: Record<string, string> = {};
  const res = {
    removeHeader: jest.fn(),
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  } as unknown as Response;
  const next = jest.fn() as NextFunction;

  middleware({ originalUrl: url, url } as Request, res, next);

  return { headers, res, next };
}

describe('createApiSecurityHeadersMiddleware', () => {
  it('sets the API defaults and removes X-Powered-By', () => {
    const { headers, res, next } = run(createApiSecurityHeadersMiddleware({ hsts: false }), '/api/clients?x=1');

    expect(res.removeHeader).toHaveBeenCalledWith('X-Powered-By');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['Content-Security-Policy']).toContain("default-src 'none'");
    expect(headers['Strict-Transport-Security']).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });

  it('sends HSTS when enabled', () => {
    const { headers } = run(createApiSecurityHeadersMiddleware({ hsts: true, hstsMaxAgeSeconds: 60 }), '/api/x');

    expect(headers['Strict-Transport-Security']).toBe('max-age=60; includeSubDomains');
  });

  it('uses the HTML policy for configured prefixes and patterns only', () => {
    const middleware = createApiSecurityHeadersMiddleware({
      hsts: false,
      htmlPathPrefixes: ['/admin/queues'],
      htmlPathPatterns: [/^\/clients\/[^/]+\/oauth\/callback$/],
    });

    expect(run(middleware, '/admin/queues').headers['Content-Security-Policy']).toContain("default-src 'self'");
    expect(run(middleware, '/admin/queues/api/queues').headers['Content-Security-Policy']).toContain(
      "default-src 'self'",
    );
    expect(run(middleware, '/clients/c1/oauth/callback?code=x').headers['Content-Security-Policy']).toContain(
      "default-src 'self'",
    );
    expect(run(middleware, '/admin/queues-other').headers['Content-Security-Policy']).toContain("default-src 'none'");
    expect(run(middleware, '/api/clients').headers['Content-Security-Policy']).toContain("default-src 'none'");
  });
});

describe('disableExpressFingerprinting', () => {
  it('disables x-powered-by', () => {
    const app = { disable: jest.fn() };

    disableExpressFingerprinting(app);

    expect(app.disable).toHaveBeenCalledWith('x-powered-by');
  });
});
