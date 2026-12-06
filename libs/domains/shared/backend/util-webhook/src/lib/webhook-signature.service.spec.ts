import { applyWebhookAuth, assertWebhookAuthCompatible } from './webhook-auth-applicator';
import { WebhookSignatureService } from './webhook-signature.service';

describe('WebhookSignatureService', () => {
  const service = new WebhookSignatureService();

  it('signs and verifies payload', () => {
    const payload = '{"type":"invoice.issued"}';
    const secret = 'test-secret';
    const header = service.sign(payload, secret, 1_700_000_000);

    expect(service.verify(payload, secret, header, 999_999_999)).toBe(true);
  });

  it('rejects tampered payload', () => {
    const header = service.sign('{"type":"invoice.issued"}', 'secret', 1_700_000_000);

    expect(service.verify('{"type":"invoice.paid"}', 'secret', header, 999_999_999)).toBe(false);
  });

  it('keeps the single-secret header format', () => {
    const header = service.sign('{}', 'secret', 1_700_000_000);

    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
  });

  it('signs with every active secret during a rotation overlap (newest first)', () => {
    const payload = '{"type":"invoice.issued"}';
    const header = service.signWithSecrets(payload, ['new-secret', 'old-secret'], 1_700_000_000);
    const parsed = service.parse(header);

    expect(header.match(/v1=/g)).toHaveLength(2);
    expect(parsed?.signatures).toHaveLength(2);
    expect(parsed?.signature).toBe(service.parse(service.sign(payload, 'new-secret', 1_700_000_000))?.signature);
    expect(service.verify(payload, 'new-secret', header, 999_999_999)).toBe(true);
    expect(service.verify(payload, 'old-secret', header, 999_999_999)).toBe(true);
    expect(service.verify(payload, 'other-secret', header, 999_999_999)).toBe(false);
  });

  it('skips duplicate and empty secrets', () => {
    const header = service.signWithSecrets('{}', ['s', 's', ''], 1_700_000_000);

    expect(header.match(/v1=/g)).toHaveLength(1);
    expect(() => service.signWithSecrets('{}', [''], 1_700_000_000)).toThrow();
  });

  it('rejects headers without signatures or outside the tolerance', () => {
    expect(service.verify('{}', 's', 't=1700000000', 999_999_999)).toBe(false);
    expect(service.verify('{}', 's', service.sign('{}', 's', 1_000), 300)).toBe(false);
  });
});

describe('applyWebhookAuth', () => {
  it('applies authorization header', () => {
    const applied = applyWebhookAuth({ authType: 'authorization', authValue: 'Bearer token' });

    expect(applied.headers.Authorization).toBe('Bearer token');
    expect(applied.queryParams).toEqual({});
  });

  it('applies custom header', () => {
    const applied = applyWebhookAuth({
      authType: 'custom_header',
      authHeaderName: 'X-Api-Key',
      authValue: 'abc',
    });

    expect(applied.headers['X-Api-Key']).toBe('abc');
  });

  it('applies query param for GET-compatible auth', () => {
    assertWebhookAuthCompatible('GET', { authType: 'query_param', authValue: 'secret' });
    const applied = applyWebhookAuth({ authType: 'query_param', authValue: 'secret' });

    expect(applied.queryParams.token).toBe('secret');
  });

  it('rejects query param auth for POST', () => {
    expect(() => assertWebhookAuthCompatible('POST', { authType: 'query_param', authValue: 'secret' })).toThrow(
      'Query parameter authentication is only supported for GET requests',
    );
  });
});
