import { firstReturnedFlow } from './mcp-oauth-rows.utils';

describe('firstReturnedFlow', () => {
  const row = { issuer_origin: 'https://auth.example.com', expires_at: '2026-12-03T10:00:00.000Z' };
  const flow = { issuerOrigin: row.issuer_origin, expiresAt: row.expires_at };

  it('reads the answers of all drivers', () => {
    expect(firstReturnedFlow([row])).toEqual(flow);
    expect(firstReturnedFlow([[row], 1])).toEqual(flow);
  });

  it.each([[[[], 0]], [[]], [undefined], [[null]], [[{ expires_at: new Date() }]], [[{ ...row, expires_at: null }]]])(
    'finds nothing in %p',
    (raw) => {
      expect(firstReturnedFlow(raw)).toBeNull();
    },
  );
});
