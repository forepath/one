import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { DnsZonesService } from './dns-zones.service';

/** Typed access to a mock of a mock map (no non-null assertions). */
function mockOf(map: Record<string, jest.Mock>, key: string): jest.Mock {
  const fn = map[key];

  if (!fn) {
    throw new Error(`Missing mock ${key}`);
  }

  return fn;
}

const REF = '0123456789abcdef0123456789abcdef';

describe('DnsZonesService', () => {
  let zones: Record<string, jest.Mock>;
  let grants: Record<string, jest.Mock>;
  let planZones: Record<string, jest.Mock>;
  let plans: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let provider: Record<string, jest.Mock>;
  let notifications: { publishDnsZone: jest.Mock };
  let service: DnsZonesService;

  beforeEach(() => {
    zones = {
      findByName: jest.fn().mockResolvedValue(null),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(async (data) => ({ id: 'zone-1', ...data })),
      save: jest.fn(async (zone) => zone),
      clearServiceHostnameFlag: jest.fn(),
      delete: jest.fn(),
    };
    grants = { findByZoneId: jest.fn().mockResolvedValue([]) };
    planZones = {
      replaceForZone: jest.fn(),
      replaceForPlan: jest.fn(),
      findByZoneId: jest.fn().mockResolvedValue([]),
      findByPlanId: jest.fn().mockResolvedValue([]),
      deleteByZoneId: jest.fn(),
    };
    notifications = { publishDnsZone: jest.fn() };
    plans = { findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'plan-1' }) };
    items = { countByDnsZoneId: jest.fn().mockResolvedValue(0) };
    users = { findByIdForTenant: jest.fn().mockResolvedValue({ id: 'user-1' }) };
    provider = {
      getType: jest.fn().mockReturnValue('cloudflare'),
      getDisplayName: jest.fn().mockReturnValue('Cloudflare'),
      getCapabilities: jest.fn().mockReturnValue({ recordTypes: ['A'], zoneCreation: true, proxied: true }),
      isConfigured: jest.fn().mockReturnValue(true),
      isValidZoneRef: jest.fn((ref: string) => /^[0-9a-f]{32}$/.test(ref)),
      getZone: jest.fn(),
      findZoneByName: jest.fn().mockResolvedValue(null),
      createZone: jest.fn(),
      deleteZone: jest.fn(),
    };
    service = new DnsZonesService(
      zones as never,
      grants as never,
      planZones as never,
      plans as never,
      items as never,
      users as never,
      {
        findProvider: jest.fn((type) => (type === 'cloudflare' ? provider : null)),
        resolveDefaultType: () => 'cloudflare',
        list: () => [provider],
      } as never,
      notifications as never,
    );
  });

  it('adopts an existing provider zone by reference after checking its name', async () => {
    mockOf(provider, 'getZone').mockResolvedValue({ ref: REF, name: 'example.com', status: 'active', nameservers: [] });

    const zone = await service.create({
      name: 'Example.com',
      kind: 'platform',
      providerZoneRef: REF,
      isServiceHostnameZone: true,
    });

    expect(zone).toEqual(
      expect.objectContaining({ name: 'example.com', providerZoneRef: REF, createdAtProvider: false }),
    );
    expect(zones['clearServiceHostnameFlag']).toHaveBeenCalled();
  });

  it('refuses a reference that belongs to a different zone', async () => {
    mockOf(provider, 'getZone').mockResolvedValue({ ref: REF, name: 'other.com', status: 'active', nameservers: [] });

    await expect(
      service.create({ name: 'example.com', kind: 'platform', providerZoneRef: REF }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses malformed references before calling the provider', async () => {
    await expect(
      service.create({ name: 'example.com', kind: 'platform', providerZoneRef: '../x' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(provider['getZone']).not.toHaveBeenCalled();
  });

  it('creates zones at the provider only on request', async () => {
    await expect(service.create({ name: 'example.com', kind: 'customer' })).rejects.toBeInstanceOf(BadRequestException);

    mockOf(provider, 'createZone').mockResolvedValue({
      ref: REF,
      name: 'example.com',
      status: 'pending',
      nameservers: ['a.ns'],
    });
    const zone = await service.create({
      name: 'example.com',
      kind: 'customer',
      createAtProvider: true,
      ownerUserId: 'user-1',
    });

    expect(zone).toEqual(
      expect.objectContaining({ createdAtProvider: true, status: 'pending', ownerUserId: 'user-1' }),
    );
  });

  it('refuses hostname / subdomain flags on customer zones', async () => {
    await expect(
      service.create({ name: 'example.com', kind: 'customer', isServiceHostnameZone: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses unknown or unconfigured providers', async () => {
    await expect(service.create({ name: 'example.com', kind: 'platform', providerType: 'nope' })).rejects.toThrow(
      'Unknown',
    );
    mockOf(provider, 'isConfigured').mockReturnValue(false);
    await expect(service.create({ name: 'example.com', kind: 'platform' })).rejects.toThrow('not configured');
  });

  it('refuses duplicate names', async () => {
    mockOf(zones, 'findByName').mockResolvedValue({ id: 'zone-x' });

    await expect(service.create({ name: 'example.com', kind: 'platform' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses deleting zones still in use', async () => {
    mockOf(zones, 'findByIdOrThrow').mockResolvedValue({ id: 'zone-1', createdAtProvider: false });
    mockOf(grants, 'findByZoneId').mockResolvedValue([{ id: 'g' }]);
    await expect(service.delete('zone-1')).rejects.toBeInstanceOf(ConflictException);

    mockOf(grants, 'findByZoneId').mockResolvedValue([]);
    mockOf(items, 'countByDnsZoneId').mockResolvedValue(2);
    await expect(service.delete('zone-1')).rejects.toBeInstanceOf(ConflictException);

    mockOf(items, 'countByDnsZoneId').mockResolvedValue(0);
    await expect(service.delete('zone-1', { deleteAtProvider: true })).rejects.toBeInstanceOf(BadRequestException);
    await service.delete('zone-1');
    expect(zones['delete']).toHaveBeenCalledWith('zone-1');
  });

  it('offers only subdomain-enabled platform zones in plans (tenant plans only)', async () => {
    mockOf(zones, 'findByIdOrThrow').mockResolvedValue({
      id: 'zone-1',
      kind: 'customer',
      allowCustomerSubdomains: false,
    });
    await expect(service.setPlanOffers('zone-1', [{ planId: 'plan-1', labelMode: 'custom' }])).rejects.toBeInstanceOf(
      BadRequestException,
    );

    mockOf(zones, 'findByIdOrThrow').mockResolvedValue({
      id: 'zone-1',
      kind: 'platform',
      allowCustomerSubdomains: true,
    });
    await service.setPlanOffers('zone-1', [{ planId: 'plan-1', labelMode: 'custom' }]);
    expect(plans['findByIdOrThrow']).toHaveBeenCalledWith('plan-1');
    expect(planZones['replaceForZone']).toHaveBeenCalledWith('zone-1', [{ planId: 'plan-1', labelMode: 'custom' }]);

    await expect(
      service.setPlanOffers('zone-1', [{ planId: 'plan-1', labelMode: 'bogus' as never }]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('plan zone offers (plan settings)', () => {
    const platform = { id: 'zone-1', name: 'apps.example.com', kind: 'platform', allowCustomerSubdomains: true };

    beforeEach(() => {
      zones['findByIds'] = jest.fn(async (ids: string[]) =>
        [platform, { ...platform, id: 'zone-old', name: 'old.example.com' }].filter((zone) => ids.includes(zone.id)),
      );
    });

    it('replaces the offers of the plan and notifies added and removed zones', async () => {
      mockOf(planZones, 'findByPlanId')
        .mockResolvedValueOnce([{ zoneId: 'zone-old' }])
        .mockResolvedValueOnce([{ zoneId: 'zone-1', zone: platform, labelMode: 'custom' }]);

      const result = await service.setPlanZoneOffers('plan-1', [{ zoneId: 'zone-1', labelMode: 'custom' }]);

      expect(planZones['replaceForPlan']).toHaveBeenCalledWith('plan-1', [{ zoneId: 'zone-1', labelMode: 'custom' }]);
      expect(notifications.publishDnsZone.mock.calls.map(([, zone]) => zone.id)).toEqual(['zone-1', 'zone-old']);
      expect(result).toEqual([{ zoneId: 'zone-1', zoneName: 'apps.example.com', labelMode: 'custom' }]);
    });

    it('clears the offers of the plan', async () => {
      await service.setPlanZoneOffers('plan-1', []);

      expect(planZones['replaceForPlan']).toHaveBeenCalledWith('plan-1', []);
    });

    it.each([
      ['a customer zone', { ...platform, kind: 'customer' }],
      ['a platform zone without customer subdomains', { ...platform, allowCustomerSubdomains: false }],
    ])('refuses %s', async (_label, zone) => {
      mockOf(zones, 'findByIds').mockResolvedValue([zone]);

      await expect(
        service.setPlanZoneOffers('plan-1', [{ zoneId: 'zone-1', labelMode: 'generated' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(planZones['replaceForPlan']).not.toHaveBeenCalled();
    });

    it('refuses an unknown zone, a duplicate zone and an invalid label mode', async () => {
      await expect(
        service.setPlanZoneOffers('plan-1', [{ zoneId: 'zone-missing', labelMode: 'generated' }]),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.setPlanZoneOffers('plan-1', [
          { zoneId: 'zone-1', labelMode: 'generated' },
          { zoneId: 'zone-1', labelMode: 'custom' },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.setPlanZoneOffers('plan-1', [{ zoneId: 'zone-1', labelMode: 'bogus' as never }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(planZones['replaceForPlan']).not.toHaveBeenCalled();
    });

    it('checks the plan before reading or writing offers', async () => {
      mockOf(plans, 'findByIdOrThrow').mockRejectedValue(new NotFoundException());

      await expect(service.getPlanZoneOffers('plan-x')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.setPlanZoneOffers('plan-x', [])).rejects.toBeInstanceOf(NotFoundException);
      expect(planZones['replaceForPlan']).not.toHaveBeenCalled();
    });
  });
});
