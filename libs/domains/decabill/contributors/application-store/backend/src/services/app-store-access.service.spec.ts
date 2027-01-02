import { AppStoreAccessService } from './app-store-access.service';

const addon = (moduleKey: string, status = 'active') => ({
  status,
  addon: { implementationType: 'module', moduleKey },
});

describe('AppStoreAccessService', () => {
  const item = {
    id: 'item',
    provisioningStatus: 'active',
    providerReference: 'server-1',
    suspendedAt: null as Date | null,
    hostname: 'Web',
    dnsZoneId: null as string | null,
  };
  const setup = (more: object = {}, modules = [addon('application-store'), addon('dns-manager')]) => {
    const services = {
      findByIdAndSubscriptionId: jest.fn(async () => ({ ...item, ...more })),
      findByIdsWithSubscription: jest.fn(async (): Promise<object[]> => []),
    };
    const zones = {
      findByIds: jest.fn(async () => [{ id: 'zone', name: 'example.org' }]),
      findById: jest.fn(async () => ({ id: 'zone', name: 'example.org' })),
    };
    const access = new AppStoreAccessService(
      { findByIdOrThrow: async () => ({ id: 'sub', userId: 'owner', status: 'active' }) } as never,
      services as never,
      { findActiveBySubscriptionId: async () => modules } as never,
      { has: () => true } as never,
      zones as never,
      { defaultBaseDomain: () => 'example.net' } as never,
    );

    return { access, services, zones };
  };
  const owner = { userId: 'owner' };

  it('tells the owner which add-ons the service has', async () => {
    await expect(setup().access.assertService('sub', 'item', owner)).resolves.toMatchObject({
      ownerUserId: 'owner',
      asAdmin: false,
      modules: { dnsManager: true, networkManager: false, interconnect: false, containerManager: false },
    });
  });

  it('hides services of others, and those without the store or a server', async () => {
    await expect(setup().access.assertService('sub', 'item', { userId: 'other' })).rejects.toThrow('not found');
    await expect(setup({}, [addon('dns-manager')]).access.assertService('sub', 'item', owner)).rejects.toThrow(
      'not enabled',
    );
    await expect(
      setup({}, [addon('application-store', 'removing')]).access.assertService('sub', 'item', owner),
    ).rejects.toThrow('not enabled');
    await expect(setup({ providerReference: ' ' }).access.assertService('sub', 'item', owner)).rejects.toThrow(
      'not found',
    );
  });

  it('opens suspended services for staff only', async () => {
    const { access } = setup({ suspendedAt: new Date() });

    await expect(access.assertService('sub', 'item', owner)).rejects.toMatchObject({ status: 403 });
    await expect(access.assertService('sub', 'item', { asAdmin: true })).resolves.toMatchObject({ asAdmin: true });
  });

  it('names servers as the customer does, and reads their zones once', async () => {
    const { access, services, zones } = setup();

    services.findByIdsWithSubscription.mockResolvedValue([
      { id: 'a', displayName: 'Mail', hostname: 'a', dnsZoneId: 'zone' },
      { id: 'b', hostname: 'B', dnsZoneId: 'zone' },
      { id: 'c', hostname: 'c', dnsZoneId: 'zone' },
      { id: 'd', hostname: 'd', dnsZoneId: null },
      { id: 'e', subscription: { number: 'SUB-1' } },
      { id: 'f' },
    ]);

    await expect(access.serverNames(['a'])).resolves.toEqual(
      new Map([
        ['a', 'Mail'],
        ['b', 'b.example.org'],
        ['c', 'c.example.org'],
        ['d', 'd.example.net'],
        ['e', 'SUB-1'],
        ['f', 'f'],
      ]),
    );
    expect(zones.findByIds).toHaveBeenCalledWith(['zone']);
  });

  it('knows the host name and the address of a server', async () => {
    const { access } = setup();

    await expect(access.serviceFqdn({ hostname: 'Web', dnsZoneId: 'zone' })).resolves.toBe('web.example.org');
    await expect(access.serviceFqdn({ hostname: 'Web', dnsZoneId: null })).resolves.toBe('web.example.net');
    await expect(access.serviceFqdn({ hostname: null, dnsZoneId: null } as never)).resolves.toBeNull();
    expect(access.publicIpv4({ serverInfoSnapshot: { publicIp: ' 203.0.113.5 ' } } as never)).toBe('203.0.113.5');
    expect(access.publicIpv4({ serverInfoSnapshot: { publicIp: '2001:db8::1' } } as never)).toBe('');
  });
});
