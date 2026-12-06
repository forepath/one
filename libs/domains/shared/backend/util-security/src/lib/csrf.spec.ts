import { issueCsrfToken, verifyCsrfToken } from './csrf';

describe('CSRF tokens', () => {
  const secret = 'x'.repeat(48);

  it('issues tokens that verify for their binding', () => {
    const token = issueCsrfToken(secret, 'session-1');

    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifyCsrfToken(secret, 'session-1', token)).toBe(true);
  });

  it('issues a different token every time', () => {
    expect(issueCsrfToken(secret, 'session-1')).not.toBe(issueCsrfToken(secret, 'session-1'));
  });

  it('rejects a token for another binding (wrong session)', () => {
    const token = issueCsrfToken(secret, 'session-1');

    expect(verifyCsrfToken(secret, 'session-2', token)).toBe(false);
  });

  it('rejects a token signed with another secret', () => {
    const token = issueCsrfToken('y'.repeat(48), 'session-1');

    expect(verifyCsrfToken(secret, 'session-1', token)).toBe(false);
  });

  it('rejects tampered tokens', () => {
    const token = issueCsrfToken(secret, 'session-1');
    const [nonce, mac] = token.split('.');
    const flipped = `${mac.startsWith('A') ? 'B' : 'A'}${mac.slice(1)}`;

    expect(verifyCsrfToken(secret, 'session-1', `${nonce}.${flipped}`)).toBe(false);
    expect(verifyCsrfToken(secret, 'session-1', `${nonce}x.${mac}`)).toBe(false);
    expect(verifyCsrfToken(secret, 'session-1', `${nonce}.${mac}AA`)).toBe(false);
  });

  it('rejects malformed tokens', () => {
    for (const token of ['', 'no-dot', '.mac', 'nonce.', 'a'.repeat(300), undefined, null, 42, {}]) {
      expect(verifyCsrfToken(secret, 'session-1', token)).toBe(false);
    }
  });

  it('rejects verification without secret or binding', () => {
    const token = issueCsrfToken(secret, 'session-1');

    expect(verifyCsrfToken('', 'session-1', token)).toBe(false);
    expect(verifyCsrfToken(secret, '', token)).toBe(false);
  });

  it('refuses to issue without secret or binding', () => {
    expect(() => issueCsrfToken('', 'session-1')).toThrow();
    expect(() => issueCsrfToken(secret, '')).toThrow();
  });
});
