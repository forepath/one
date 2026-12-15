import { ServiceHostnameDnsService } from './service-hostname-dns.service';

/** Typed access to a mock of a mock map (no non-null assertions). */
function mockOf(map: Record<string, jest.Mock>, key: string): jest.Mock {
  const fn = map[key];

  if (!fn) {
    throw new Error(`Missing mock ${key}`);
  }

  return fn;
}

const ZONE_REF = '0123456789abcdef0123456789abcdef';
const LEGACY_REF = 'abcdefabcdefabcdefabcdefabcdefab';

describe('ServiceHostnameDnsService', () => {
  const originalEnv = { ...process.env };
  let zones: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let provider: Record<string, jest.Mock>;
  let service: ServiceHostnameDnsService;
  const hostnameZone = {
    id: 'zone-1',
    name: 'apps.example.com',
    providerType: 'cloudflare',
    providerZoneRef: ZONE_REF,
    isServiceHostnameZone: true,
  };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env['CLOUDFLARE_ZONE_ID'];
    delete process.env['DNS_BASE_DOMAIN'];
    zones = {
      findServiceHostnameZone: jest.fn().mockResolvedValue(null),
      findById: jest.fn().mockResolvedValue(null),
      countAll: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (data) => ({ id: 'zone-new', ...data })),
    };
    items = { updateDnsTarget: jest.fn() };
    provider = {
      isConfigured: jest.fn().mockReturnValue(true),
      isValidZoneRef: jest.fn((ref: string) => /^[0-9a-f]{32}$/.test(ref)),
      createRecord: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      getRecord: jest.fn(),
      listRecords: jest.fn().mockResolvedValue([]),
      deleteRecord: jest.fn(),
    };
    service = new ServiceHostnameDnsService(
      zones as never,
      items as never,
      { findProvider: jest.fn().mockReturnValue(provider) } as never,
    );
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('prefers the hostname zone and records it on the item', async () => {
    mockOf(zones, 'findServiceHostnameZone').mockResolvedValue(hostnameZone);
    const target = await service.resolveTarget();

    expect(target.baseDomain).toBe('apps.example.com');

    await service.createHostnameRecord('item-1', 'brave-bear-ab12c', '1.2.3.4', target);

    expect(provider['createRecord']).toHaveBeenCalledWith(ZONE_REF, {
      type: 'A',
      name: 'brave-bear-ab12c.apps.example.com',
      content: '1.2.3.4',
      ttl: 1,
      proxied: false,
    });
    expect(items['updateDnsTarget']).toHaveBeenCalledWith('item-1', 'zone-1', 'rec-1');
  });

  it('falls back to the legacy configuration', async () => {
    process.env['CLOUDFLARE_ZONE_ID'] = LEGACY_REF;
    process.env['DNS_BASE_DOMAIN'] = 'legacy.example';
    const target = await service.resolveTarget();

    expect(target).toEqual({ zone: null, baseDomain: 'legacy.example' });
    await service.createHostnameRecord('item-1', 'brave-bear-ab12c', '1.2.3.4', target);
    expect(provider['createRecord']).toHaveBeenCalledWith(
      LEGACY_REF,
      expect.objectContaining({ name: 'brave-bear-ab12c.legacy.example' }),
    );
  });

  it('skips record creation without any DNS configuration', async () => {
    await service.createHostnameRecord('item-1', 'brave-bear-ab12c', '1.2.3.4', await service.resolveTarget());

    expect(provider['createRecord']).not.toHaveBeenCalled();
  });

  it('refuses hostnames with dots', async () => {
    mockOf(zones, 'findServiceHostnameZone').mockResolvedValue(hostnameZone);
    await service.createHostnameRecord('item-1', 'a.b', '1.2.3.4', await service.resolveTarget());

    expect(provider['createRecord']).not.toHaveBeenCalled();
  });

  it('deletes the stored record from the item zone only when it still matches', async () => {
    mockOf(zones, 'findById').mockResolvedValue(hostnameZone);
    mockOf(provider, 'getRecord').mockResolvedValue({
      id: 'rec-1',
      type: 'A',
      name: 'brave-bear-ab12c.apps.example.com',
    });

    await service.deleteHostnameRecord({
      id: 'item-1',
      hostname: 'brave-bear-ab12c',
      dnsZoneId: 'zone-1',
      dnsRecordRef: 'rec-1',
    });
    expect(provider['deleteRecord']).toHaveBeenCalledWith(ZONE_REF, 'rec-1');
    expect(items['updateDnsTarget']).toHaveBeenCalledWith('item-1', null, null);

    mockOf(provider, 'deleteRecord').mockClear();
    mockOf(provider, 'getRecord').mockResolvedValue({ id: 'rec-1', type: 'A', name: 'someone-else.apps.example.com' });
    await service.deleteHostnameRecord({
      id: 'item-1',
      hostname: 'brave-bear-ab12c',
      dnsZoneId: 'zone-1',
      dnsRecordRef: 'rec-1',
    });
    expect(provider['deleteRecord']).not.toHaveBeenCalled();
  });

  it('builds FQDNs from the item zone, else the legacy base domain', async () => {
    mockOf(zones, 'findById').mockResolvedValue(hostnameZone);
    await expect(service.getFqdn({ hostname: 'h', dnsZoneId: 'zone-1' })).resolves.toBe('h.apps.example.com');
    await expect(service.getFqdn({ hostname: 'h', dnsZoneId: null })).resolves.toBe('h.spirde.com');
    await expect(service.getFqdn({ hostname: undefined, dnsZoneId: null })).resolves.toBeUndefined();
  });

  it('adopts the legacy configuration as hostname zone once, after the provider confirms the name', async () => {
    process.env['CLOUDFLARE_ZONE_ID'] = LEGACY_REF;
    process.env['DNS_BASE_DOMAIN'] = 'Legacy.Example';
    provider['getZone'] = jest
      .fn()
      .mockResolvedValue({ ref: LEGACY_REF, name: 'legacy.example', status: 'active', nameservers: ['a.ns'] });

    await expect(service.adoptLegacyZone()).resolves.toEqual(
      expect.objectContaining({
        name: 'legacy.example',
        providerZoneRef: LEGACY_REF,
        isServiceHostnameZone: true,
        kind: 'platform',
        nameservers: ['a.ns'],
      }),
    );

    mockOf(zones, 'countAll').mockResolvedValue(1);
    mockOf(zones, 'create').mockClear();
    await expect(service.adoptLegacyZone()).resolves.toBeNull();
    expect(mockOf(zones, 'create')).not.toHaveBeenCalled();
  });

  it('never adopts a zone reference that belongs to another domain', async () => {
    process.env['CLOUDFLARE_ZONE_ID'] = LEGACY_REF;
    process.env['DNS_BASE_DOMAIN'] = 'example.com';
    provider['getZone'] = jest
      .fn()
      .mockResolvedValue({ ref: LEGACY_REF, name: 'spirde.com', status: 'active', nameservers: [] });

    await expect(service.adoptLegacyZone()).resolves.toBeNull();
    expect(mockOf(zones, 'create')).not.toHaveBeenCalled();
  });

  it('does not adopt without provider credentials (name cannot be verified)', async () => {
    process.env['CLOUDFLARE_ZONE_ID'] = LEGACY_REF;
    process.env['DNS_BASE_DOMAIN'] = 'legacy.example';
    mockOf(provider, 'isConfigured').mockReturnValue(false);

    await expect(service.adoptLegacyZone()).resolves.toBeNull();
    expect(mockOf(zones, 'create')).not.toHaveBeenCalled();
  });
});
