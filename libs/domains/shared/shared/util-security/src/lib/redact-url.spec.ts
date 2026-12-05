import { REDACTED_VALUE, redactQueryString, redactUrl } from './redact-url';

describe('redactUrl', () => {
  it('redacts query values and keeps parameter names', () => {
    expect(redactUrl('https://api.example.com/files?token=abc&download=1')).toBe(
      'https://api.example.com/files?token=REDACTED&download=REDACTED',
    );
  });

  it('works for paths with a query', () => {
    expect(redactUrl('/api/auth/callback?code=x&state=y')).toBe('/api/auth/callback?code=REDACTED&state=REDACTED');
  });

  it('redacts userinfo', () => {
    expect(redactUrl('https://user:pass@db.example.com:5432/x')).toBe('https://REDACTED@db.example.com:5432/x');
  });

  it('keeps flags without value, drops empty parts and the fragment', () => {
    expect(redactUrl('https://x.example/a?flag&&b=1#secret-fragment')).toBe('https://x.example/a?flag&b=REDACTED');
  });

  it('returns URLs without query or credentials unchanged', () => {
    expect(redactUrl('https://x.example/a/b')).toBe('https://x.example/a/b');
    expect(redactUrl('')).toBe('');
  });

  it('exposes the replacement marker', () => {
    expect(REDACTED_VALUE).toBe('REDACTED');
  });
});

describe('redactQueryString', () => {
  it('redacts a bare query string', () => {
    expect(redactQueryString('email=a%40b.example&page=2')).toBe('email=REDACTED&page=REDACTED');
    expect(redactQueryString('')).toBe('');
  });
});
