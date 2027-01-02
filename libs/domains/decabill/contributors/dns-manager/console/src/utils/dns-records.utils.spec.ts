import { DOMAIN_DETAIL, SERVICE } from '../testing/dns-manager.testing';

import {
  dnsDomainRecordTarget,
  dnsRecordTypesFor,
  emptyDnsRecordForm,
  isSameDnsRecordTarget,
  toDnsRecordInput,
} from './dns-records.utils';

describe('DNS record helpers', () => {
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

    expect(dnsRecordTypesFor(true, types)).toEqual(['A', 'TXT']);
    expect(dnsRecordTypesFor(false, types)).toEqual(types);
  });
});

describe('dnsDomainRecordTarget', () => {
  it('reads own domains directly and subdomains through their service', () => {
    expect(dnsDomainRecordTarget(DOMAIN_DETAIL, true)).toEqual({ kind: 'domain', domainId: 'z1', adminMode: true });
    expect(dnsDomainRecordTarget({ ...DOMAIN_DETAIL, type: 'subdomain', services: [SERVICE] }, false)).toEqual({
      kind: 'grant',
      subscriptionId: 's1',
      itemId: 'i1',
      grantId: 'z1',
      adminMode: false,
    });
  });

  it('finds no records of a subdomain whose service has no server', () => {
    const services = [{ ...SERVICE, itemId: null }];

    expect(dnsDomainRecordTarget({ ...DOMAIN_DETAIL, type: 'subdomain', services }, false)).toBeNull();
  });

  it('stays the same when only the status of the domain changes', () => {
    const target = dnsDomainRecordTarget(DOMAIN_DETAIL, false);

    expect(isSameDnsRecordTarget(target, dnsDomainRecordTarget({ ...DOMAIN_DETAIL, status: 'error' }, false))).toBe(
      true,
    );
    expect(isSameDnsRecordTarget(target, null)).toBe(false);
  });
});
