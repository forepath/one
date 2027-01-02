import { inAppUserRoom, sanitizeInAppParams, sanitizeInAppText, scopedInAppRoom } from './in-app-notification.utils';

describe('texts and rooms of notices', () => {
  it('keeps primitive params only and caps strings', () => {
    const params = sanitizeInAppParams({
      name: 'srv-1',
      count: 3,
      ok: true,
      none: null,
      nan: Number.NaN,
      nested: { a: 1 },
      list: [1, 2],
      fn: () => 1,
      at: new Date('2026-12-21T10:00:00.000Z'),
      'bad key': 'x',
      long: 'x'.repeat(500),
    });

    expect(params).toEqual({
      name: 'srv-1',
      count: 3,
      ok: true,
      none: null,
      at: '2026-12-21T10:00:00.000Z',
      long: `${'x'.repeat(199)}…`,
    });
  });

  it('strips control and bidi characters from texts', () => {
    expect(sanitizeInAppText('a\u0000b\u202ec\n\nd', 50)).toBe('a b c d');
  });

  it('scopes rooms per tenant', () => {
    expect(scopedInAppRoom('t1', inAppUserRoom('u1'))).toBe('t1::user:u1');
  });
});
