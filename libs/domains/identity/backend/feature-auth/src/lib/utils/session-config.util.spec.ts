import {
  buildAppJwtModuleOptions,
  getAppSessionAbsoluteTtlSeconds,
  getSessionAbsoluteTtlSeconds,
  getSessionCookieSameSite,
  getSessionIdleTtlSeconds,
  parseSessionDurationSeconds,
  resolveCsrfSecret,
  resolveJwtAudience,
  resolveJwtIssuer,
} from './session-config.util';

describe('session-config.util', () => {
  it('parses durations in seconds or with units', () => {
    expect(parseSessionDurationSeconds(undefined, 5)).toBe(5);
    expect(parseSessionDurationSeconds('120', 5)).toBe(120);
    expect(parseSessionDurationSeconds('15m', 5)).toBe(900);
    expect(parseSessionDurationSeconds('2h', 5)).toBe(7200);
    expect(parseSessionDurationSeconds('7d', 5)).toBe(604_800);
    expect(parseSessionDurationSeconds('0', 5)).toBe(5);
    expect(parseSessionDurationSeconds('-1d', 5)).toBe(5);
    expect(parseSessionDurationSeconds('soon', 5)).toBe(5);
  });

  it('uses 7 / 30 / 90 day defaults and caps the idle lifetime', () => {
    expect(getSessionIdleTtlSeconds({})).toBe(7 * 86_400);
    expect(getSessionAbsoluteTtlSeconds({})).toBe(30 * 86_400);
    expect(getAppSessionAbsoluteTtlSeconds({})).toBe(90 * 86_400);
    expect(getSessionIdleTtlSeconds({ SESSION_IDLE_TTL: '60d', SESSION_ABSOLUTE_TTL: '10d' })).toBe(10 * 86_400);
  });

  it('reads SESSION_COOKIE_SAMESITE (Strict default)', () => {
    expect(getSessionCookieSameSite({})).toBe('Strict');
    expect(getSessionCookieSameSite({ SESSION_COOKIE_SAMESITE: 'lax' })).toBe('Lax');
    expect(getSessionCookieSameSite({ SESSION_COOKIE_SAMESITE: 'None' })).toBe('None');
    expect(getSessionCookieSameSite({ SESSION_COOKIE_SAMESITE: 'bogus' })).toBe('Strict');
  });

  it('resolves issuer and audience', () => {
    expect(resolveJwtIssuer({})).toBe('forepath');
    expect(resolveJwtIssuer({ JWT_ISSUER: 'acme' })).toBe('acme');
    expect(resolveJwtAudience('decabill', {})).toBe('decabill');
    expect(resolveJwtAudience('decabill', { JWT_AUDIENCE: 'custom' })).toBe('custom');
    expect(resolveJwtAudience(undefined, { PRODUCT_NAME: 'Acme Console!' })).toBe('acme-console');
    expect(resolveJwtAudience(undefined, {})).toBe('forepath-api');
  });

  it('pins HS256 and signs / verifies iss and aud', () => {
    const options = buildAppJwtModuleOptions('users', 'decabill');

    expect(options.global).toBe(true);
    expect(options.signOptions).toEqual(
      expect.objectContaining({ algorithm: 'HS256', expiresIn: 900, issuer: 'forepath', audience: 'decabill' }),
    );
    expect(options.verifyOptions).toEqual({ algorithms: ['HS256'], issuer: 'forepath', audience: 'decabill' });
  });

  it('derives the CSRF secret from JWT_SECRET unless CSRF_SECRET is set', () => {
    const derived = resolveCsrfSecret({ JWT_SECRET: 'j'.repeat(40), NODE_ENV: 'production' });

    expect(derived).toMatch(/^[0-9a-f]{64}$/);
    expect(derived).not.toContain('jjjj');
    expect(resolveCsrfSecret({ JWT_SECRET: 'j'.repeat(40), CSRF_SECRET: 'c'.repeat(40), NODE_ENV: 'production' })).toBe(
      'c'.repeat(40),
    );
    expect(() =>
      resolveCsrfSecret({ JWT_SECRET: 'j'.repeat(40), CSRF_SECRET: 'short', NODE_ENV: 'production' }),
    ).toThrow(/CSRF_SECRET/);
  });
});
