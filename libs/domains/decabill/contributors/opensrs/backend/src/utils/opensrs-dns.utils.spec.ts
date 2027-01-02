import { toRecord, toRow, zoneOf } from './opensrs-dns.utils';

describe('opensrs-dns.utils', () => {
  it('describes a zone', () => {
    expect(zoneOf('example.com', true)).toEqual({
      ref: 'example.com',
      name: 'example.com',
      status: 'active',
      nameservers: ['ns1.systemdns.com', 'ns2.systemdns.com', 'ns3.systemdns.com'],
    });
  });

  it.each([
    ['A', { subdomain: 'www', ip_address: '192.0.2.1' }, '192.0.2.1', null],
    ['AAAA', { subdomain: 'www', ipv6_address: '2001:db8::1' }, '2001:db8::1', null],
    ['MX', { subdomain: 'www', hostname: 'mail.example.com', priority: '5' }, 'mail.example.com', 5],
    [
      'SRV',
      { subdomain: 'www', priority: '1', weight: '2', port: '3', hostname: 's.example.com' },
      '2 3 s.example.com',
      1,
    ],
    ['TXT', { subdomain: 'www', text: 'v=spf1' }, 'v=spf1', null],
    ['CNAME', { subdomain: 'www', hostname: 'x.example.com' }, 'x.example.com', null],
  ])('reads and writes %s records', (type, row, content, priority) => {
    const record = toRecord(type, row, 'example.com');

    expect(record).toEqual({ type, name: 'www.example.com', ttl: 1, proxied: null, content, priority });
    expect(toRow(record, 'example.com')).toEqual(row);
  });
});
