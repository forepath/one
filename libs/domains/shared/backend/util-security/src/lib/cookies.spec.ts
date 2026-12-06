import { appendSetCookie, parseCookieHeader, serializeCookie } from './cookies';

describe('parseCookieHeader', () => {
  it('parses name/value pairs, first occurrence wins', () => {
    expect(parseCookieHeader('a=1; b=two; a=3')).toEqual({ a: '1', b: 'two' });
  });

  it('decodes values and strips quotes', () => {
    expect(parseCookieHeader('x=%20hello%3B; y="quoted"')).toEqual({ x: ' hello;', y: 'quoted' });
  });

  it('keeps undecodable values as-is and skips malformed parts', () => {
    expect(parseCookieHeader('bad=%E0%A4%A; =novalue; noequals; ok=1')).toEqual({ bad: '%E0%A4%A', ok: '1' });
  });

  it('accepts header arrays and missing headers', () => {
    expect(parseCookieHeader(['a=1', 'b=2'])).toEqual({ a: '1', b: '2' });
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('')).toEqual({});
  });

  it('keeps prototype names as plain entries without touching Object.prototype', () => {
    const cookies = parseCookieHeader('__proto__=x; constructor=y; toString=z; ok=1');

    expect(Object.getPrototypeOf(cookies)).toBeNull();
    expect(cookies['__proto__']).toBe('x');
    expect(cookies['constructor']).toBe('y');
    expect(cookies['toString']).toBe('z');
    expect(cookies['ok']).toBe('1');
    expect(({} as Record<string, unknown>)['ok']).toBeUndefined();
  });
});

describe('serializeCookie', () => {
  it('serializes the attributes', () => {
    const cookie = serializeCookie('__Host-fp_session', 'a b', {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      maxAgeSeconds: 60,
    });

    expect(cookie).toMatch(/^__Host-fp_session=a%20b; Path=\/; Max-Age=60; Expires=[^;]+; /);
    expect(cookie).toMatch(/; HttpOnly; Secure; SameSite=Strict$/);
    expect(cookie).not.toContain('Domain=');
  });

  it('enforces the __Host- prefix rules (Secure and Path=/)', () => {
    expect(() => serializeCookie('__Host-fp_session', 'v', { secure: false })).toThrow(/__Host-/);
    expect(() => serializeCookie('__Host-fp_session', 'v', { secure: true, path: '/api' })).toThrow(/__Host-/);
    expect(() => serializeCookie('__Host-fp_session', 'v', { secure: true })).not.toThrow();
  });

  it('requires Secure for SameSite=None', () => {
    expect(() => serializeCookie('fp_session', 'v', { sameSite: 'None' })).toThrow(/SameSite=None/);
    expect(serializeCookie('fp_session', 'v', { sameSite: 'None', secure: true })).toContain('SameSite=None');
  });

  it('allows non-prefixed cookies without Secure (plain-HTTP dev origins)', () => {
    expect(serializeCookie('fp_session', 'v', { httpOnly: true, sameSite: 'Lax' })).toBe(
      'fp_session=v; Path=/; HttpOnly; SameSite=Lax',
    );
  });

  it('expires cookies with maxAgeSeconds 0 and clamps negatives', () => {
    expect(serializeCookie('fp_session', '', { maxAgeSeconds: 0 })).toContain('Max-Age=0');
    expect(serializeCookie('fp_session', '', { maxAgeSeconds: -5 })).toContain('Max-Age=0');
  });

  it('rejects invalid cookie names', () => {
    expect(() => serializeCookie('bad name', 'v')).toThrow(/Invalid cookie name/);
    expect(() => serializeCookie('a;b', 'v')).toThrow(/Invalid cookie name/);
  });
});

describe('appendSetCookie', () => {
  function response(initial?: unknown) {
    const headers: Record<string, unknown> = initial === undefined ? {} : { 'Set-Cookie': initial };

    return {
      headers,
      getHeader: (name: string) => headers[name],
      setHeader: (name: string, value: string | string[]) => {
        headers[name] = value;
      },
    };
  }

  it('keeps cookies set by other code', () => {
    const res = response('other=1');

    appendSetCookie(res, 'fp_session=v');

    expect(res.headers['Set-Cookie']).toEqual(['other=1', 'fp_session=v']);
  });

  it('handles existing arrays and no previous cookie', () => {
    const withArray = response(['a=1', 'b=2']);
    const empty = response();

    appendSetCookie(withArray, 'c=3');
    appendSetCookie(empty, 'c=3');

    expect(withArray.headers['Set-Cookie']).toEqual(['a=1', 'b=2', 'c=3']);
    expect(empty.headers['Set-Cookie']).toEqual(['c=3']);
  });
});
