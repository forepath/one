import { dnsRecordTypesFor, emptyDnsRecordForm, toDnsRecordInput } from './dns-records.util';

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
