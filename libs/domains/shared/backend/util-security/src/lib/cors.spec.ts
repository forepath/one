import {
  buildApiCorsOptions,
  DEFAULT_DEVELOPMENT_CORS_ORIGINS,
  isLoopbackOrigin,
  resolveCorsOrigins,
  SESSION_CORS_ALLOWED_HEADERS,
  stripTrailingSlashes,
} from './cors';

function allows(origin: unknown, requestOrigin: string | undefined): boolean {
  let allowed = false;
  const callback = (_error: Error | null, allow?: boolean) => {
    allowed = allow === true;
  };

  (origin as (o: string | undefined, cb: typeof callback) => void)(requestOrigin, callback);

  return allowed;
}

describe('resolveCorsOrigins', () => {
  it('uses an explicit CORS_ORIGIN list with credentials', () => {
    const env = { CORS_ORIGIN: 'https://a.example, https://b.example/', NODE_ENV: 'production' };
    const resolved = resolveCorsOrigins(env);

    expect(resolved).toMatchObject({
      mode: 'explicit',
      origin: ['https://a.example', 'https://b.example'],
      credentials: true,
    });
  });

  it('keeps a literal * as wildcard without credentials', () => {
    expect(resolveCorsOrigins({ CORS_ORIGIN: '*', NODE_ENV: 'development' })).toMatchObject({
      mode: 'wildcard',
      origin: '*',
      credentials: false,
    });
  });

  it('disables CORS in production-like runs without CORS_ORIGIN (including unset NODE_ENV)', () => {
    for (const env of [{ NODE_ENV: 'production' }, {}, { NODE_ENV: 'staging' }]) {
      expect(resolveCorsOrigins(env)).toMatchObject({ mode: 'disabled', origin: [], credentials: false });
    }
  });

  it('allows the local dev servers and loopback origins in development without CORS_ORIGIN', () => {
    const resolved = resolveCorsOrigins({ NODE_ENV: 'development' });

    expect(resolved.mode).toBe('development-default');
    expect(resolved.credentials).toBe(true);
    expect(allows(resolved.origin, 'http://localhost:4100')).toBe(true);
    expect(allows(resolved.origin, 'http://127.0.0.1:4202')).toBe(true);
    expect(allows(resolved.origin, 'http://localhost:51234')).toBe(true);
    expect(allows(resolved.origin, undefined)).toBe(true);
    expect(allows(resolved.origin, 'https://evil.example')).toBe(false);
    expect(allows(resolved.origin, 'http://localhost.evil.example')).toBe(false);
  });
});

describe('DEFAULT_DEVELOPMENT_CORS_ORIGINS', () => {
  it('lists localhost and 127.0.0.1 for the frontend ports', () => {
    expect(DEFAULT_DEVELOPMENT_CORS_ORIGINS).toEqual(
      expect.arrayContaining(['http://localhost:4100', 'http://127.0.0.1:4100', 'http://localhost:4500']),
    );
  });
});

describe('isLoopbackOrigin', () => {
  it('matches loopback origins only', () => {
    expect(isLoopbackOrigin('http://localhost')).toBe(true);
    expect(isLoopbackOrigin('https://[::1]:8443')).toBe(true);
    expect(isLoopbackOrigin('http://127.0.0.1:3000')).toBe(true);
    expect(isLoopbackOrigin('http://127.0.0.2')).toBe(false);
    expect(isLoopbackOrigin('http://localhost:3000/path')).toBe(false);
    expect(isLoopbackOrigin(undefined)).toBe(false);
  });
});

describe('buildApiCorsOptions', () => {
  it('adds the session transport headers and keeps app headers', () => {
    const { options, resolved } = buildApiCorsOptions(
      {
        methods: ['GET', 'POST'],
        allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
        exposedHeaders: ['X-Correlation-Id'],
      },
      { CORS_ORIGIN: 'https://a.example' },
    );

    expect(resolved.mode).toBe('explicit');
    expect(options.credentials).toBe(true);
    expect(options.allowedHeaders).toEqual(['Content-Type', ...SESSION_CORS_ALLOWED_HEADERS, 'X-Entry-Version']);
    expect(SESSION_CORS_ALLOWED_HEADERS).toEqual(['X-CSRF-Token', 'X-Session-Transport']);
    expect(options.exposedHeaders).toEqual(['X-Correlation-Id']);
    expect(options.methods).toEqual(['GET', 'POST']);
  });
});

describe('stripTrailingSlashes', () => {
  it('removes every trailing slash and keeps the rest', () => {
    expect(stripTrailingSlashes('https://app.example.com///')).toBe('https://app.example.com');
    expect(stripTrailingSlashes('/a//b/')).toBe('/a//b');
    expect(stripTrailingSlashes('///')).toBe('');
    expect(stripTrailingSlashes('')).toBe('');
  });

  it('handles long slash runs in linear time', () => {
    const value = `${'/'.repeat(100_000)}x`;
    const started = Date.now();

    expect(stripTrailingSlashes(value)).toBe(value);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
