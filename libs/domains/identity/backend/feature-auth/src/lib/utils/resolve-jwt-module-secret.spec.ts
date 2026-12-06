import { resolveJwtModuleSecret } from './resolve-jwt-module-secret';

describe('resolveJwtModuleSecret', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.JWT_SECRET;
    delete process.env.JEST_WORKER_ID;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns trimmed JWT_SECRET when set', () => {
    process.env.JWT_SECRET = '  secret  ';

    expect(resolveJwtModuleSecret('users')).toBe('secret');
  });

  it('uses test default when NODE_ENV is test and secret missing', () => {
    process.env.NODE_ENV = 'test';

    expect(resolveJwtModuleSecret('users')).toBe('test-jwt-secret');
  });

  it('uses test default when JEST_WORKER_ID is set and secret missing', () => {
    process.env.NODE_ENV = 'production';
    process.env.JEST_WORKER_ID = '1';

    expect(resolveJwtModuleSecret('oidc')).toBe('test-jwt-secret');
  });

  it('rejects short secrets outside the test context', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'too-short';

    expect(() => resolveJwtModuleSecret('users')).toThrow(/JWT_SECRET must be at least 32 characters/);
  });

  it('accepts strong secrets outside the test context', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'x'.repeat(48);

    expect(resolveJwtModuleSecret('users')).toBe('x'.repeat(48));
  });

  it('keeps accepting short secrets in test workers', () => {
    process.env.NODE_ENV = 'production';
    process.env.JEST_WORKER_ID = '1';
    process.env.JWT_SECRET = 'short';

    expect(resolveJwtModuleSecret('users')).toBe('short');
  });

  it('throws when not in test context and secret missing', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JEST_WORKER_ID;

    expect(() => resolveJwtModuleSecret('users')).toThrow('JWT_SECRET must be set when AUTHENTICATION_METHOD=users');
  });
});
