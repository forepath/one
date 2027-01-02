import { BadRequestException, ConflictException } from '@nestjs/common';

import { DnsManagerApiService } from './dns-manager-api.service';

const ZONE = { id: 'zone-1', kind: 'customer', ownerUserId: 'user-1', providerZoneRef: 'ref-1' };
const INPUT = {
  name: 'example.org',
  userId: 'user-1',
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  dnsAccountId: null,
  adoptExisting: false,
};

describe('DnsManagerApiService', () => {
  const access = { assertAccess: jest.fn() };
  const assignments = { assignDomain: jest.fn() };
  const ownDomains = { create: jest.fn() };
  const ownedRecords = { ensureOwnedRecord: jest.fn() };
  const zones = { findByName: jest.fn(), findById: jest.fn() };
  const grants = { existsByZoneAndSubscription: jest.fn() };
  const hosting = { providerForZone: jest.fn() };
  const accounts = { modeOfPlan: jest.fn(), requireUsable: jest.fn() };
  const api = new DnsManagerApiService(
    {} as never,
    access as never,
    assignments as never,
    ownDomains as never,
    ownedRecords as never,
    zones as never,
    grants as never,
    hosting as never,
    accounts as never,
  );

  beforeEach(() => jest.resetAllMocks());

  it('never takes a zone of somebody else', async () => {
    zones.findByName.mockResolvedValue({ ...ZONE, ownerUserId: 'user-2' });
    await expect(api.ensureDomainZone(INPUT as never)).rejects.toBeInstanceOf(ConflictException);

    zones.findByName.mockResolvedValue({ ...ZONE, kind: 'platform' });
    await expect(api.ensureDomainZone(INPUT as never)).rejects.toBeInstanceOf(ConflictException);
    expect(assignments.assignDomain).not.toHaveBeenCalled();
  });

  it('creates a missing zone for the customer and assigns it once', async () => {
    zones.findByName.mockResolvedValue(null);
    ownDomains.create.mockResolvedValue(ZONE);
    grants.existsByZoneAndSubscription.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await expect(api.ensureDomainZone(INPUT as never)).resolves.toBe(ZONE);
    await api.ensureDomainZone(INPUT as never);

    expect(ownDomains.create).toHaveBeenCalledWith('user-1', 'example.org', {
      asAdmin: true,
      createdBy: 'customer',
      adoptExisting: false,
    });
    expect(assignments.assignDomain).toHaveBeenCalledTimes(1);
  });

  it('only finds zones of the customer', async () => {
    zones.findById.mockResolvedValue(ZONE);

    await expect(api.findOwnZone('user-1', 'zone-1')).resolves.toBe(ZONE);
    await expect(api.findOwnZone('user-2', 'zone-1')).resolves.toBeNull();
  });

  it('follows what the plan says about own DNS accounts', async () => {
    accounts.modeOfPlan.mockResolvedValue('prohibited');
    await expect(api.assertDnsAccount('user-1', 'plan-1', 'account-1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(api.assertDnsAccount('user-1', 'plan-1', null)).resolves.toBeUndefined();

    accounts.modeOfPlan.mockResolvedValue('required');
    await expect(api.assertDnsAccount('user-1', 'plan-1', null)).rejects.toBeInstanceOf(BadRequestException);
    await api.assertDnsAccount('user-1', 'plan-1', 'account-1');
    expect(accounts.requireUsable).toHaveBeenCalledWith('user-1', 'account-1');
  });

  it('refuses DNSSEC where the provider cannot sign', async () => {
    hosting.providerForZone.mockResolvedValue({ getDisplayName: () => 'Mock' });

    await expect(api.supportsDnssec(ZONE as never)).resolves.toBe(false);
    await expect(api.dnssec(ZONE as never, true)).rejects.toBeInstanceOf(BadRequestException);
  });
});
