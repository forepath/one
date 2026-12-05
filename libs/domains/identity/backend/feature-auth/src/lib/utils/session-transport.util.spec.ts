import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_NAME_INSECURE } from '@forepath/shared/shared/util-security';

import {
  applySessionTransport,
  clearRefreshCookie,
  readRefreshTokenCookie,
  usesInsecureRefreshCookie,
  type IssuedSessionTokens,
  type SessionTransportRequest,
} from './session-transport.util';

function response() {
  const headers = new Map<string, unknown>();

  return {
    headers,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
    setHeader: (name: string, value: string | string[]) => headers.set(name.toLowerCase(), value),
    cookies: () => (headers.get('set-cookie') as string[] | undefined) ?? [],
  };
}

const tokens: IssuedSessionTokens = {
  accessToken: 'access',
  expiresIn: 900,
  csrfToken: 'csrf',
  sessionId: 'sid-1',
  refreshToken: 'fp_rs_refresh',
  refreshExpiresIn: 1000,
};

function request(overrides: Partial<SessionTransportRequest> = {}): SessionTransportRequest {
  return { headers: {}, secure: true, protocol: 'https', hostname: 'api.example.com', ...overrides };
}

describe('session-transport.util', () => {
  afterEach(() => {
    delete process.env.SESSION_COOKIE_SAMESITE;
  });

  it('sets the __Host- refresh cookie on HTTPS and keeps the token out of the body', () => {
    const res = response();
    const body = applySessionTransport(request(), res, tokens, { user: { id: 'u' } });

    expect(body).toEqual({ user: { id: 'u' }, access_token: 'access', expires_in: 900, csrf_token: 'csrf' });
    expect(res.cookies()).toHaveLength(1);
    expect(res.cookies()[0]).toMatch(
      new RegExp(
        `^${REFRESH_COOKIE_NAME}=fp_rs_refresh; Path=/; Max-Age=1000; Expires=.+; HttpOnly; Secure; SameSite=Strict$`,
      ),
    );
    expect(res.getHeader('Cache-Control')).toBe('no-store');
  });

  it('honours SESSION_COOKIE_SAMESITE', () => {
    process.env.SESSION_COOKIE_SAMESITE = 'None';

    const res = response();

    applySessionTransport(request(), res, tokens, {});
    expect(res.cookies()[0]).toContain('SameSite=None');
  });

  it('uses the secure cookie on plain-HTTP localhost', () => {
    const req = request({ secure: false, protocol: 'http', hostname: 'localhost' });
    const res = response();

    expect(usesInsecureRefreshCookie(req)).toBe(false);
    applySessionTransport(req, res, tokens, {});
    expect(res.cookies()[0].startsWith(`${REFRESH_COOKIE_NAME}=`)).toBe(true);
  });

  it('falls back to the insecure cookie (no Secure, SameSite=None → Lax) on plain HTTP LAN hosts', () => {
    process.env.SESSION_COOKIE_SAMESITE = 'None';

    const req = request({ secure: false, protocol: 'http', hostname: '192.168.1.20' });
    const res = response();

    applySessionTransport(req, res, tokens, {});
    expect(res.cookies()[0].startsWith(`${REFRESH_COOKIE_NAME_INSECURE}=`)).toBe(true);
    expect(res.cookies()[0]).not.toContain('Secure');
    expect(res.cookies()[0]).toContain('SameSite=Lax');
  });

  it('never uses the insecure cookie in production-like runs (proxy without TRUST_PROXY)', () => {
    const originalNodeEnv = process.env.NODE_ENV;

    process.env.NODE_ENV = 'production';

    try {
      expect(usesInsecureRefreshCookie(request({ secure: false, protocol: 'http', hostname: 'api.example.com' }))).toBe(
        false,
      );
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('returns the refresh token in the body for X-Session-Transport: body and sets no cookie', () => {
    const res = response();
    const body = applySessionTransport(request({ headers: { 'x-session-transport': 'body' } }), res, tokens, {});

    expect(body).toEqual(expect.objectContaining({ refresh_token: 'fp_rs_refresh', refresh_expires_in: 1000 }));
    expect(res.cookies()).toHaveLength(0);
  });

  it('sets nothing without a new refresh token (grace-window refresh)', () => {
    const res = response();
    const body = applySessionTransport(request(), res, { ...tokens, refreshToken: undefined }, {});

    expect(body).not.toHaveProperty('refresh_token');
    expect(res.cookies()).toHaveLength(0);
  });

  it('reads the refresh cookie, ignoring the insecure variant on HTTPS', () => {
    expect(readRefreshTokenCookie(request({ headers: { cookie: `${REFRESH_COOKIE_NAME}=abc; other=1` } }))).toBe('abc');
    expect(
      readRefreshTokenCookie(request({ headers: { cookie: `${REFRESH_COOKIE_NAME_INSECURE}=abc` } })),
    ).toBeUndefined();
    expect(
      readRefreshTokenCookie(
        request({
          secure: false,
          protocol: 'http',
          hostname: '192.168.1.20',
          headers: { cookie: `${REFRESH_COOKIE_NAME_INSECURE}=abc` },
        }),
      ),
    ).toBe('abc');
  });

  it('expires both cookie variants on plain HTTP and only the secure one on HTTPS', () => {
    const httpsRes = response();

    clearRefreshCookie(request(), httpsRes);
    expect(httpsRes.cookies()).toHaveLength(1);
    expect(httpsRes.cookies()[0]).toContain('Max-Age=0');

    const httpRes = response();

    clearRefreshCookie(request({ secure: false, protocol: 'http', hostname: '10.0.0.2' }), httpRes);
    expect(httpRes.cookies()).toHaveLength(2);

    const bodyRes = response();

    clearRefreshCookie(request({ headers: { 'x-session-transport': 'body' } }), bodyRes);
    expect(bodyRes.cookies()).toHaveLength(0);
  });
});
