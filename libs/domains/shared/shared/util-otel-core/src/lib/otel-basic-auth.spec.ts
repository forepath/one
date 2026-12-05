import { isOtelBasicAuthAuthorized, parseOtelBasicAuthHeader, safeEqualOtelSecret } from './otel-basic-auth';

function basic(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

describe('otel-basic-auth', () => {
  const credentials = { username: 'otel', password: 'secret' };

  it('authorizes matching credentials', () => {
    expect(isOtelBasicAuthAuthorized(basic('otel', 'secret'), credentials)).toBe(true);
  });

  it('rejects a missing header, a non-Basic scheme and wrong credentials', () => {
    expect(isOtelBasicAuthAuthorized(undefined, credentials)).toBe(false);
    expect(isOtelBasicAuthAuthorized('Bearer token', credentials)).toBe(false);
    expect(isOtelBasicAuthAuthorized(basic('otel', 'wrong'), credentials)).toBe(false);
    expect(isOtelBasicAuthAuthorized(basic('other', 'secret'), credentials)).toBe(false);
  });

  it('never authorizes when expected credentials are empty', () => {
    expect(isOtelBasicAuthAuthorized(basic('', ''), { username: '', password: '' })).toBe(false);
    expect(isOtelBasicAuthAuthorized(basic('otel', ''), { username: 'otel', password: '' })).toBe(false);
  });

  it('keeps colons inside the password', () => {
    expect(parseOtelBasicAuthHeader(basic('otel', 'a:b:c'))).toEqual({ username: 'otel', password: 'a:b:c' });
    expect(isOtelBasicAuthAuthorized(basic('otel', 'a:b:c'), { username: 'otel', password: 'a:b:c' })).toBe(true);
  });

  it('returns null for headers without a separator', () => {
    expect(parseOtelBasicAuthHeader(`Basic ${Buffer.from('nocolon').toString('base64')}`)).toBeNull();
  });

  it('compares secrets of different lengths without throwing', () => {
    expect(safeEqualOtelSecret('short', 'a-much-longer-secret')).toBe(false);
    expect(safeEqualOtelSecret('same', 'same')).toBe(true);
  });
});
