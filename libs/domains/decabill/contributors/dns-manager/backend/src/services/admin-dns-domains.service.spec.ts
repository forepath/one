import { BadRequestException, NotFoundException } from '@nestjs/common';

import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';

import { AdminDnsDomainsService } from './admin-dns-domains.service';
import { DnsDomainDetailsService } from './dns-domain-details.service';

describe('AdminDnsDomainsService', () => {
  const zones = { findAll: jest.fn(), findByIdOrThrow: jest.fn() };
  const grants = { findByZoneId: jest.fn(), findByZoneIdWithSubscription: jest.fn(), findByIdAndZoneId: jest.fn() };
  const services = { findBySubscriptionIds: jest.fn(), findLiveProvisionedWithActiveModule: jest.fn() };
  const users = { findByIdForTenant: jest.fn() };
  const hosting = { providerForZone: jest.fn(), requireProviderOrNull: jest.fn() };
  const access = { assertAccess: jest.fn() };
  const assignments = { assignDomain: jest.fn(), unassignDomain: jest.fn() };
  const records = { list: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const accounts = { summaries: jest.fn(), modesOfPlans: jest.fn() };
  const zone = (overrides: object = {}) => ({
    id: 'zone-1',
    name: 'example.org',
    kind: 'customer',
    providerType: 'mock',
    status: 'active',
    nameservers: ['ns1.example'],
    ownerUserId: 'user-1',
    createdBy: 'customer',
    createdAt: new Date(),
    ...overrides,
  });
  const grant = (overrides: object = {}) => ({
    id: 'grant-1',
    zoneId: 'zone-1',
    zone: zone(),
    scope: 'zone',
    label: '@',
    access: 'write',
    origin: 'customer',
    subscriptionId: 'sub-1',
    subscription: { id: 'sub-1', userId: 'user-1', number: 'SUB-1' },
    createdAt: new Date(),
    ...overrides,
  });
  let service: AdminDnsDomainsService;

  beforeEach(() => {
    jest.resetAllMocks();
    zones.findByIdOrThrow.mockResolvedValue(zone());
    grants.findByZoneId.mockResolvedValue([]);
    grants.findByZoneIdWithSubscription.mockResolvedValue([]);
    services.findBySubscriptionIds.mockResolvedValue([]);
    services.findLiveProvisionedWithActiveModule.mockResolvedValue([]);
    accounts.summaries.mockResolvedValue(new Map());
    accounts.modesOfPlans.mockResolvedValue(new Map());
    users.findByIdForTenant.mockImplementation(async (id: string) => ({ id, email: `${id}@example.org` }));
    service = new AdminDnsDomainsService(
      zones as never,
      grants as never,
      hosting as never,
      users as never,
      access as never,
      assignments as never,
      new DnsDomainDetailsService(grants as never, services as never, hosting as never, accounts as never),
      records as never,
      DNS_MANAGER_SETTINGS.values,
    );
  });

  it('has zones as soon as the tenant has one', async () => {
    zones.findAll.mockResolvedValue([]);
    await expect(service.hasZones()).resolves.toBe(false);
    zones.findAll.mockResolvedValue([zone()]);
    await expect(service.hasZones()).resolves.toBe(true);
  });

  it('shows the customer and the services of a domain', async () => {
    grants.findByZoneIdWithSubscription.mockResolvedValue([grant()]);

    const view = await service.get('zone-1');

    expect(view).toMatchObject({ id: 'zone-1', writable: true, services: [{ grantId: 'grant-1', removable: true }] });
    expect(JSON.stringify(view)).toContain('user-1@example.org');
  });

  it('changes records without the limit of customers', async () => {
    const input = { type: 'A', content: '1.1.1.1' };

    await service.createRecord('zone-1', input);

    expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ asAdmin: true, root: 'example.org' }), input);
  });

  describe('records', () => {
    it('of platform zones cannot be changed by admins here', async () => {
      zones.findByIdOrThrow.mockResolvedValue(zone({ kind: 'platform' }));

      await expect(service.createRecord('zone-1', { type: 'A', content: '1.1.1.1' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  it('takes a domain off a service only through a grant of this domain', async () => {
    grants.findByIdAndZoneId.mockResolvedValue(null);

    await expect(service.unassign('zone-1', 'grant-x')).rejects.toBeInstanceOf(NotFoundException);
    expect(assignments.unassignDomain).not.toHaveBeenCalled();
  });
});
