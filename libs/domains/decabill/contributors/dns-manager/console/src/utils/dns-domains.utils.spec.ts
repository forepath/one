import { dnsDomainReadOnlyMessage, dnsDomainRemoveMessage, dnsGrantDetailItems } from './dns-domains.utils';

describe('facts and texts of domains', () => {
  it('lists the facts of the selected domain, for subdomains the zone instead of nameservers', () => {
    const zone = {
      id: 'z1',
      name: 'example.com',
      nameservers: ['ns1.example', 'ns2.example'],
      providerName: 'Cloudflare',
      inCustomerAccount: false,
      lastVerifiedAt: null,
    };
    const facts = (grant: object, adminMode: boolean) =>
      dnsGrantDetailItems(
        { createdAt: '2026-12-01T00:00:00.000Z', origin: 'admin', zone, ...grant } as never,
        50,
        adminMode,
      );
    const keys = (items: ReturnType<typeof facts>) => items.map(({ key }) => key);
    const own = facts({ scope: 'zone' }, false);

    expect(keys(own)).toEqual(['nameservers', 'hosting', 'recordQuota', 'lastVerified', 'created']);
    expect(own[0].value).toBe('ns1.example, ns2.example');
    expect(own[4].hint).toBeUndefined();

    const subdomain = facts({ scope: 'subdomain' }, false);

    expect(keys(subdomain)).toEqual(['hosting', 'parentZone', 'recordQuota', 'created']);
    expect(subdomain[3].hint).toBe('By our team');
    expect(keys(facts({ scope: 'zone' }, true))).toEqual([
      'nameservers',
      'provider',
      'recordQuota',
      'lastVerified',
      'created',
    ]);
  });

  it('says whether removing deletes the zone or only disconnects it', () => {
    expect(dnsDomainRemoveMessage({ name: 'a.example', dnsAccount: null })).toContain('deleted at our DNS provider');
    expect(
      dnsDomainRemoveMessage({ name: 'a.example', dnsAccount: { id: 'x', name: 'x', status: 'valid' } }),
    ).toContain('stay in your DNS account');
  });

  it('explains why records cannot be changed', () => {
    expect(dnsDomainReadOnlyMessage(null)).toBeNull();
    expect(
      (['access', 'suspended', 'unavailable', 'account'] as const).map((reason) => dnsDomainReadOnlyMessage(reason)),
    ).toEqual([
      expect.stringContaining('view the records'),
      expect.stringContaining('suspended'),
      expect.stringContaining('not available'),
      expect.stringContaining('rejects the credentials'),
    ]);
  });
});
