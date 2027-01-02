import { LeasedHostnameDnsService } from './leased-hostname-dns.service';

describe('LeasedHostnameDnsService', () => {
  const before = process.env['DNS_BASE_DOMAIN'];
  const service = new LeasedHostnameDnsService(
    { findServiceHostnameZone: async () => null } as never,
    { findProvider: () => undefined } as never,
  );

  afterEach(() => {
    if (before === undefined) delete process.env['DNS_BASE_DOMAIN'];
    else process.env['DNS_BASE_DOMAIN'] = before;
  });

  it('knows the domain of host names that belong to no zone', () => {
    process.env['DNS_BASE_DOMAIN'] = 'Example.com.';
    expect(service.defaultBaseDomain()).toBe('example.com');
    delete process.env['DNS_BASE_DOMAIN'];
    expect(service.defaultBaseDomain()).toBe('spirde.com');
  });

  it('has no name for a label without a usable zone', async () => {
    await expect(service.fqdnOf('calm-fox')).resolves.toBeNull();
    await expect(service.publish('calm-fox', '203.0.113.5')).rejects.toThrow('No DNS zone');
  });
});
