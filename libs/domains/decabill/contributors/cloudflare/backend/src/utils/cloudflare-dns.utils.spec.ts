import { mapDnssec, mapRecord, mapZone, toPayload } from './cloudflare-dns.utils';

describe('cloudflare-dns.utils', () => {
  it.each([
    ['active', 'active'],
    ['pending', 'pending'],
    ['initializing', 'pending'],
    ['moved', 'error'],
    [undefined, 'error'],
  ])('reads the zone state %s', (status, expected) => {
    expect(mapZone({ id: '1', name: 'Example.com', status })).toEqual({
      ref: '1',
      name: 'example.com',
      status: expected,
      nameservers: [],
    });
  });

  it('has a key only when all of its parts are there', () => {
    expect(mapDnssec({ status: 'active', key_tag: 7, algorithm: '13', digest_type: '2', digest: null })).toEqual({
      enabled: true,
      ds: null,
    });
    expect(mapDnssec({ status: 'pending', key_tag: 7, algorithm: '13', digest_type: '2', digest: 'ab' })).toEqual({
      enabled: true,
      ds: { keyTag: 7, algorithm: 13, digestType: 2, digest: 'AB' },
    });
  });

  it('reads records with structured data', () => {
    const record = { id: '1', type: 'CAA', name: 'Example.com.', content: '', ttl: 1 };

    expect(mapRecord({ ...record, data: { flags: 0, tag: 'issue', value: 'ca.example' } })).toEqual({
      id: '1',
      type: 'CAA',
      name: 'example.com',
      content: '0 issue "ca.example"',
      ttl: 1,
      priority: null,
      proxied: null,
    });
    expect(mapRecord({ ...record, type: 'SRV', data: { weight: 1, port: 2, target: 'x' } }).content).toBe('1 2 x');
  });

  it('writes each type as Cloudflare expects it', () => {
    const input = { name: 'example.com', ttl: 1 };

    expect(toPayload({ ...input, type: 'CNAME', content: 'x', proxied: true })).toMatchObject({ proxied: true });
    expect(toPayload({ ...input, type: 'TXT', content: 'x' })).toEqual({ ...input, type: 'TXT', content: 'x' });
    expect(toPayload({ ...input, type: 'MX', content: 'x' })).toMatchObject({ content: 'x', priority: 10 });
    expect(toPayload({ ...input, type: 'CAA', content: '0 issue "ca.example"' })).toMatchObject({
      data: { flags: 0, tag: 'issue', value: 'ca.example' },
    });
  });
});
