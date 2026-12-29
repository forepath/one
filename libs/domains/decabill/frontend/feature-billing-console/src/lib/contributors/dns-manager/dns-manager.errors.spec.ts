import '@angular/localize/init';

import { dnsErrorLink, dnsErrorMessage } from './dns-manager.errors';

const http = (body: unknown) => ({ error: body });

describe('DNS errors', () => {
  it('translates known codes and keeps other server messages', () => {
    expect(
      dnsErrorMessage(
        http({ code: 'DNS_DOMAIN_COVERED_BY_OWN', relation: 'parent', parent: { id: 'z', name: 'a.example' } }),
      ),
    ).toContain('part of your domain a.example');
    expect(dnsErrorMessage(http({ code: 'DNS_DOMAIN_LIMIT_REACHED', limit: 10 }))).toContain('10');
    expect(dnsErrorMessage(http({ code: 'SOMETHING', message: 'Raw message' }))).toBe('Raw message');
    expect(dnsErrorMessage(http({ message: ['a', 'b'] }))).toBe('a, b');
  });

  it('points to the own domain or the DNS tab of the offering service only', () => {
    expect(dnsErrorLink(http({ code: 'DNS_DOMAIN_COVERED_BY_OWN', parent: { id: 'z', name: 'a.example' } }))).toEqual([
      '/addons',
      'domains',
      'z',
    ]);
    expect(
      dnsErrorLink(
        http({ code: 'DNS_DOMAIN_COVERED_BY_OFFER', offer: { zoneName: 'p', subscriptionId: 's', itemId: 'i' } }),
      ),
    ).toEqual(['/subscriptions', 's', 'services', 'i', 'dns-manager']);
    expect(dnsErrorLink(http({ code: 'DNS_DOMAIN_COVERED_BY_OFFER', offer: { zoneName: 'p' } }))).toBeNull();
    expect(dnsErrorLink(http({ code: 'DNS_DOMAIN_ALREADY_MANAGED' }))).toBeNull();
  });
});
