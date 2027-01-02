import {
  normalizeProviderKey,
  qualifyProviderNoticeCode,
  toProviderMessage,
  toProviderNotice,
  toProviderNoticeEvent,
  toProviderRecovery,
} from './provider-notices.utils';

const find = (data: Record<string, unknown>, clientId?: string) =>
  toProviderNotice({ type: 'provider.notice', scopeKey: 'instance', clientId, data });

describe('codes of providers', () => {
  it('start with the provider', () => {
    expect(qualifyProviderNoticeCode('hetzner', 'quota_low')).toBe('hetzner.quota_low');
    expect(qualifyProviderNoticeCode('hetzner', 'hetzner.quota_low')).toBe('hetzner.quota_low');
    expect(qualifyProviderNoticeCode('digital-ocean', 'quota_low')).toBe('digital_ocean.quota_low');
    expect([qualifyProviderNoticeCode('hetzner', 'Bad Code!'), normalizeProviderKey('---')]).toEqual([null, null]);
  });
});

describe('event of a provider', () => {
  const problem = { providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: 'c-1' };

  it('only has simple values and trimmed texts', () => {
    expect(
      toProviderNoticeEvent(problem, {
        code: 'quota_low',
        severity: 'bogus' as never,
        params: { remaining: 1, nested: {} as never },
        defaultMessage: { en: '  Low  ', de: ' ' },
      }),
    ).toEqual({
      clientId: 'c-1',
      data: { ...problem, severity: 'info', params: { remaining: 1 }, defaultMessage: { en: 'Low' } },
    });
    expect(toProviderMessage({ en: ' ' })).toBeUndefined();
  });

  it('tells those who got the notice that it is fine again', () => {
    expect(toProviderRecovery({ ...problem, clientId: null }, { en: 'Fine' })).toEqual({
      audience: { scopeKey: 'instance', rooms: ['staff:admins'] },
      draft: {
        type: 'provider.notice',
        severity: 'success',
        source: 'hetzner',
        params: { providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null, resolved: true },
        defaultMessage: { en: 'Fine' },
      },
    });
  });
});

describe('toProviderNotice', () => {
  it('has the provider as source and a limit for it', () => {
    const notice = find({
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      severity: 'warning',
      clientId: null,
      params: { remaining: 2, nested: { no: true } },
      defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' },
    });

    expect(notice?.message).toEqual({
      rooms: ['staff:admins'],
      draft: {
        type: 'provider.notice',
        severity: 'warning',
        source: 'hetzner',
        params: { remaining: 2, providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null },
        defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' },
        resolveKey: 'provider:hetzner.quota_low:instance',
      },
      limit: { key: 'hetzner:', events: 20, windowMs: 60_000 },
    });
  });

  it('only keeps problems open', () => {
    const fields = { providerKey: 'x', code: 'x.y' };

    expect(find({ ...fields, severity: 'danger' }, 'c-1')?.message).toMatchObject({
      rooms: ['client:c-1', 'staff:admins'],
      draft: { resolveKey: 'provider:x.y:c-1' },
    });
    expect(find({ ...fields, severity: 'info' }, 'c-1')?.message?.draft).not.toHaveProperty('resolveKey');
    expect(find({ providerKey: 'x' })).toBeNull();
  });
});
