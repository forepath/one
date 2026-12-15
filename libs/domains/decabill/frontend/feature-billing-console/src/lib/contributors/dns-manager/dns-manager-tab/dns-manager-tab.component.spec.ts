import '@angular/localize/init';

import { dnsAddKinds, dnsRecordTypesForGrant, emptyDnsRecordForm, toDnsRecordInput } from './dns-manager-tab.component';

describe('DNS Manager tab helpers', () => {
  it('sends priorities only for MX / SRV and proxying only for proxiable types', () => {
    expect(
      toDnsRecordInput({ ...emptyDnsRecordForm(), type: 'MX', name: ' ', content: ' mail.example.com ', priority: 10 }),
    ).toEqual({
      type: 'MX',
      name: '@',
      content: 'mail.example.com',
      ttl: 1,
      priority: 10,
    });
    expect(
      toDnsRecordInput({
        ...emptyDnsRecordForm(),
        type: 'A',
        name: 'www',
        content: '1.2.3.4',
        proxied: true,
        priority: 5,
      }),
    ).toEqual({
      type: 'A',
      name: 'www',
      content: '1.2.3.4',
      ttl: 1,
      proxied: true,
    });
    expect(toDnsRecordInput({ ...emptyDnsRecordForm(), type: 'TXT', content: 'x', ttl: '300' as never })).toEqual({
      type: 'TXT',
      name: '@',
      content: 'x',
      ttl: 300,
    });
  });

  it('hides NS for subdomain grants', () => {
    const types = ['A', 'NS', 'TXT'];

    expect(dnsRecordTypesForGrant({ scope: 'subdomain' } as never, types)).toEqual(['A', 'TXT']);
    expect(dnsRecordTypesForGrant({ scope: 'zone' } as never, types)).toEqual(types);
  });

  it('offers one add flow with the kinds the user may add', () => {
    expect(dnsAddKinds({ adminMode: false, canClaimSubdomain: true, canAddOwnDomain: true })).toEqual([
      'subdomain',
      'own',
    ]);
    expect(dnsAddKinds({ adminMode: false, canClaimSubdomain: false, canAddOwnDomain: false })).toEqual([]);
    expect(dnsAddKinds({ adminMode: true, canClaimSubdomain: true, canAddOwnDomain: true })).toEqual(['own', 'grant']);
  });
});
