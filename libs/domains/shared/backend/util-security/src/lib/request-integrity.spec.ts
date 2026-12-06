import {
  checkTrustedBrowserRequest,
  isUnsafeHttpMethod,
  parseOriginAllowlist,
  resolveEffectiveOriginAllowlist,
} from './request-integrity';

describe('parseOriginAllowlist', () => {
  it('trims, lowercases, drops empties and trailing slashes', () => {
    expect(parseOriginAllowlist(' https://App.example.com/ , ,http://localhost:4100')).toEqual([
      'https://app.example.com',
      'http://localhost:4100',
    ]);
    expect(parseOriginAllowlist(undefined)).toEqual([]);
    expect(parseOriginAllowlist('  ')).toEqual([]);
  });
});

describe('isUnsafeHttpMethod', () => {
  it('treats everything except GET / HEAD / OPTIONS as unsafe', () => {
    expect(isUnsafeHttpMethod('get')).toBe(false);
    expect(isUnsafeHttpMethod('HEAD')).toBe(false);
    expect(isUnsafeHttpMethod('OPTIONS')).toBe(false);
    expect(isUnsafeHttpMethod('POST')).toBe(true);
    expect(isUnsafeHttpMethod('PROPFIND')).toBe(true);
    expect(isUnsafeHttpMethod(undefined)).toBe(true);
  });
});

describe('resolveEffectiveOriginAllowlist', () => {
  it('prefers CORS_ORIGIN', () => {
    const env = { CORS_ORIGIN: 'https://app.example.com', NODE_ENV: 'development' };

    expect(resolveEffectiveOriginAllowlist(env)).toEqual(['https://app.example.com']);
  });

  it('falls back to the local dev origins only in development / test', () => {
    expect(resolveEffectiveOriginAllowlist({ NODE_ENV: 'development' })).toContain('http://localhost:4100');
    expect(resolveEffectiveOriginAllowlist({ NODE_ENV: 'production' })).toEqual([]);
    expect(resolveEffectiveOriginAllowlist({})).toEqual([]);
  });
});

describe('checkTrustedBrowserRequest', () => {
  const allowlist = ['https://app.example.com'];
  const request = (headers: Record<string, string | undefined>) => ({ method: 'POST', headers });

  it('accepts allowlisted origins (case and trailing slash insensitive)', () => {
    expect(checkTrustedBrowserRequest(request({ origin: 'https://App.example.com/' }), { allowlist })).toBeNull();
  });

  it('rejects a missing origin when required', () => {
    expect(checkTrustedBrowserRequest(request({}), { allowlist, requireOrigin: true })).toBe('origin-missing');
    expect(checkTrustedBrowserRequest(request({ origin: 'null' }), { allowlist, requireOrigin: true })).toBe(
      'origin-missing',
    );
  });

  it('without an origin only rejects cross-site fetches when the origin is optional', () => {
    expect(checkTrustedBrowserRequest(request({}), { allowlist })).toBeNull();
    expect(checkTrustedBrowserRequest(request({ 'sec-fetch-site': 'same-origin' }), { allowlist })).toBeNull();
    expect(checkTrustedBrowserRequest(request({ 'sec-fetch-site': 'cross-site' }), { allowlist })).toBe(
      'cross-site-fetch',
    );
  });

  it('rejects origins outside the allowlist', () => {
    expect(checkTrustedBrowserRequest(request({ origin: 'https://evil.example' }), { allowlist })).toBe(
      'origin-not-allowed',
    );
    expect(
      checkTrustedBrowserRequest(request({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }), {
        allowlist,
      }),
    ).toBe('cross-site-fetch');
  });

  it('accepts allowlisted cross-site origins (consoles on another site)', () => {
    expect(
      checkTrustedBrowserRequest(request({ origin: 'https://app.example.com', 'sec-fetch-site': 'cross-site' }), {
        allowlist,
      }),
    ).toBeNull();
  });

  it('fails closed without an allowlist and honours the wildcard', () => {
    expect(checkTrustedBrowserRequest(request({ origin: 'https://app.example.com' }), { allowlist: [] })).toBe(
      'allowlist-not-configured',
    );
    expect(checkTrustedBrowserRequest(request({ origin: 'https://any.example' }), { allowlist: ['*'] })).toBeNull();
  });

  it('reads array header values', () => {
    expect(
      checkTrustedBrowserRequest(
        { headers: { origin: ['https://app.example.com', 'https://evil.example'] } },
        {
          allowlist,
        },
      ),
    ).toBeNull();
  });

  it('defaults to the effective allowlist from the environment', () => {
    const originalEnv = process.env;

    process.env = { ...originalEnv, CORS_ORIGIN: 'https://app.example.com' };

    try {
      expect(checkTrustedBrowserRequest(request({ origin: 'https://app.example.com' }))).toBeNull();
      expect(checkTrustedBrowserRequest(request({ origin: 'https://evil.example' }))).toBe('origin-not-allowed');
    } finally {
      process.env = originalEnv;
    }
  });
});
