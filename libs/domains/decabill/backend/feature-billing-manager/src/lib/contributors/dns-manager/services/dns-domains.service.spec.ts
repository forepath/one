import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { DnsDomainsService } from './dns-domains.service';
import type { DnsCustomerState } from './dns-own-domains.service';

const code = (value: string) => ({ response: expect.objectContaining({ code: value }) });

describe('DnsDomainsService', () => {
  const zones = { findByOwner: jest.fn(), findById: jest.fn(), findByIdOrThrow: jest.fn(), countByOwner: jest.fn() };
  const grants = {
    findByUserId: jest.fn(),
    findByZoneId: jest.fn(),
    findByZoneIdWithSubscription: jest.fn(),
    findByIdAndZoneId: jest.fn(),
  };
  const items = { findBySubscriptionIds: jest.fn(), findLiveProvisionedWithActiveModule: jest.fn() };
  const users = { findByIdForTenant: jest.fn() };
  const provider = {
    getDisplayName: () => 'Cloudflare',
    getCapabilities: () => ({ recordTypes: ['A'], proxied: true, zoneCreation: true }),
  };
  const zonesService = {
    providerForZone: jest.fn(),
    requireProviderOrNull: jest.fn(),
    refreshFromProvider: jest.fn(),
  };
  const manager = { assertAccess: jest.fn(), assignDomain: jest.fn(), unassignDomain: jest.fn() };
  const own = { customerState: jest.fn(), assertMayAdd: jest.fn(), create: jest.fn(), remove: jest.fn() };
  const records = { list: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const accounts = { summaries: jest.fn(), modesOfPlans: jest.fn(), requireUsable: jest.fn() };
  let state: DnsCustomerState;
  let service: DnsDomainsService;
  const zone = (overrides: object = {}) => ({
    id: 'zone-1',
    name: 'example.org',
    kind: 'customer',
    providerType: 'mock',
    providerZoneRef: 'ref-1',
    status: 'active',
    nameservers: ['ns1.example'],
    ownerUserId: 'user-1',
    createdBy: 'customer',
    createdAtProvider: true,
    activatedAt: new Date(),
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
  const item = (overrides: object = {}) => ({
    id: 'item-1',
    subscriptionId: 'sub-1',
    provisioningStatus: 'active',
    displayName: 'Web',
    suspendedAt: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    state = {
      available: true,
      allowCustomerZones: true,
      allowDnsAccounts: false,
      defaultAccess: 'write',
      recordQuota: 100,
    };
    own.customerState.mockImplementation(async () => state);
    zones.findByOwner.mockResolvedValue([zone()]);
    zones.findById.mockResolvedValue(zone());
    zones.findByIdOrThrow.mockResolvedValue(zone());
    zones.countByOwner.mockResolvedValue(0);
    grants.findByUserId.mockResolvedValue([]);
    grants.findByZoneId.mockResolvedValue([]);
    grants.findByZoneIdWithSubscription.mockResolvedValue([]);
    items.findBySubscriptionIds.mockResolvedValue([item()]);
    items.findLiveProvisionedWithActiveModule.mockResolvedValue([]);
    zonesService.providerForZone.mockResolvedValue(provider);
    accounts.summaries.mockResolvedValue(new Map());
    accounts.modesOfPlans.mockResolvedValue(new Map());
    zonesService.requireProviderOrNull.mockReturnValue(provider);
    service = new DnsDomainsService(
      zones as never,
      grants as never,
      items as never,
      users as never,
      zonesService as never,
      manager as never,
      own as never,
      records as never,
      accounts as never,
    );
  });

  it('lists own domains and subdomains of platform zones together, marked by type', async () => {
    const platform = zone({ id: 'zone-p', name: 'spirde.com', kind: 'platform', ownerUserId: null });

    grants.findByUserId.mockResolvedValue([
      grant(),
      grant({ id: 'grant-s', scope: 'subdomain', label: 'acme', zoneId: 'zone-p', zone: platform }),
    ]);

    const { domains, limits } = await service.list('user-1');

    expect(domains).toEqual([
      expect.objectContaining({
        id: 'grant-s',
        type: 'subdomain',
        name: 'acme.spirde.com',
        parentZone: 'spirde.com',
        deletable: false,
      }),
      expect.objectContaining({ id: 'zone-1', type: 'own', name: 'example.org', parentZone: null, deletable: false }),
    ]);
    // The zone's other content stays hidden.
    expect(domains[0].nameservers).toEqual([]);
    expect(limits).toMatchObject({ canAdd: true, domainCount: 1 });
  });

  it('offers deleting only while no service uses the domain', async () => {
    expect((await service.list('user-1')).domains[0].deletable).toBe(true);
    grants.findByUserId.mockResolvedValue([grant()]);
    expect((await service.list('user-1')).domains[0].deletable).toBe(false);
  });

  describe('other customers', () => {
    beforeEach(() => zones.findById.mockResolvedValue(zone({ ownerUserId: 'user-2' })));

    it('never reach a domain, whatever they call', async () => {
      const calls: Array<() => Promise<unknown>> = [
        () => service.get('user-1', 'zone-1'),
        () => service.verify('user-1', 'zone-1'),
        () => service.delete('user-1', 'zone-1'),
        () => service.listRecords('user-1', 'zone-1'),
        () => service.createRecord('user-1', 'zone-1', { type: 'A', content: '1.1.1.1' }),
        () => service.updateRecord('user-1', 'zone-1', 'r1', { type: 'A', content: '1.1.1.1' }),
        () => service.deleteRecord('user-1', 'zone-1', 'r1'),
        () => service.listAssignableServices('user-1', 'zone-1'),
        () => service.assign('user-1', 'zone-1', { subscriptionId: 'sub-1', itemId: 'item-1' }),
      ];

      for (const call of calls) await expect(call()).rejects.toBeInstanceOf(NotFoundException);

      expect(own.remove).not.toHaveBeenCalled();
      expect(records.create).not.toHaveBeenCalled();
    });

    it('cannot unassign a domain from a foreign service', async () => {
      grants.findByIdAndZoneId.mockResolvedValue(grant({ subscription: { userId: 'user-2' } }));

      await expect(service.unassign('user-1', 'zone-1', 'grant-1')).rejects.toBeInstanceOf(NotFoundException);
      expect(manager.unassignDomain).not.toHaveBeenCalled();
    });
  });

  it('never opens a platform zone by its id', async () => {
    zones.findById.mockResolvedValue(zone({ kind: 'platform', ownerUserId: null }));
    grants.findByUserId.mockResolvedValue([grant({ scope: 'subdomain', label: 'acme' })]);

    await expect(service.listRecords('user-1', 'zone-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('records', () => {
    const write = () => service.createRecord('user-1', 'zone-1', { type: 'A', content: '1.1.1.1' });

    it('can be edited without a service', async () => {
      await write();

      expect(records.create).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: 'zone',
          root: 'example.org',
          asAdmin: false,
          recordQuota: 100,
          subscriptionId: null,
        }),
        expect.anything(),
      );
    });

    it('are locked while one of the services is suspended, but still readable', async () => {
      grants.findByUserId.mockResolvedValue([grant(), grant({ id: 'grant-2', subscriptionId: 'sub-2' })]);
      items.findBySubscriptionIds.mockResolvedValue([
        item(),
        item({ id: 'i2', subscriptionId: 'sub-2', suspendedAt: new Date() }),
      ]);

      await expect(write()).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.listRecords('user-1', 'zone-1')).resolves.toBeUndefined();
      expect(records.create).not.toHaveBeenCalled();
    });

    it('are locked while one assignment is read-only', async () => {
      grants.findByUserId.mockResolvedValue([grant(), grant({ id: 'grant-2', access: 'read' })]);

      await expect(write()).rejects.toMatchObject(code('DNS_DOMAIN_READ_ONLY'));
    });

    it('are locked without a service when the add-on is not available or read-only by default', async () => {
      state = { ...state, available: false };
      await expect(write()).rejects.toMatchObject(code('DNS_DOMAIN_READ_ONLY'));

      state = { ...state, available: true, defaultAccess: 'read' };
      await expect(write()).rejects.toMatchObject(code('DNS_DOMAIN_READ_ONLY'));
    });

    it('of platform zones cannot be changed by admins here', async () => {
      zones.findByIdOrThrow.mockResolvedValue(zone({ kind: 'platform' }));

      await expect(service.createRecordAsAdmin('zone-1', { type: 'A', content: '1.1.1.1' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('own DNS accounts', () => {
    const accountZone = zone({ customerDnsAccountId: 'acc-1' });

    it('shows the account and counts it apart from domains at the operator', async () => {
      zones.findByOwner.mockResolvedValue([zone(), zone({ ...accountZone, id: 'zone-2', name: 'mine.org' })]);
      accounts.summaries.mockResolvedValue(
        new Map([['acc-1', { id: 'acc-1', name: 'CF', status: 'valid', userId: 'user-1' }]]),
      );

      const { domains, limits } = await service.list('user-1');

      expect(domains.map((row) => row.dnsAccount)).toEqual([null, { id: 'acc-1', name: 'CF', status: 'valid' }]);
      expect(limits).toMatchObject({ domainCount: 1, accounts: { domainCount: 1, canAdd: false } });
    });

    it('make a domain read-only while the credentials are rejected', async () => {
      zones.findById.mockResolvedValue(accountZone);
      accounts.summaries.mockResolvedValue(
        new Map([['acc-1', { id: 'acc-1', name: 'CF', status: 'invalid', userId: 'user-1' }]]),
      );

      await expect(service.get('user-1', 'zone-1')).resolves.toMatchObject({
        writable: false,
        readOnlyReason: 'account',
      });
      await expect(service.createRecord('user-1', 'zone-1', { type: 'A', content: '1.1.1.1' })).rejects.toMatchObject(
        code('DNS_DOMAIN_READ_ONLY'),
      );
    });

    it('can be prepared before a plan offers the add-on; domains at the operator cannot', async () => {
      state.available = false;
      state.allowDnsAccounts = true;
      zones.findById.mockResolvedValue(accountZone);
      accounts.summaries.mockResolvedValue(
        new Map([['acc-1', { id: 'acc-1', name: 'CF', status: 'valid', userId: 'user-1' }]]),
      );

      await expect(service.get('user-1', 'zone-1')).resolves.toMatchObject({ writable: true, readOnlyReason: null });
      await expect(service.list('user-1')).resolves.toMatchObject({
        limits: { canAdd: false, accounts: { canAdd: true } },
      });
      await expect(service.isVisible('user-1')).resolves.toBe(true);

      zones.findById.mockResolvedValue(zone());
      await expect(service.get('user-1', 'zone-1')).resolves.toMatchObject({ readOnlyReason: 'unavailable' });
    });

    it('must belong to the caller when a domain is added', async () => {
      accounts.requireUsable.mockRejectedValue(new NotFoundException());

      await expect(service.create('user-1', 'new.org', 'acc-foreign')).rejects.toBeInstanceOf(NotFoundException);
      expect(own.assertMayAdd).toHaveBeenCalledWith('user-1', 'account');
      expect(own.create).not.toHaveBeenCalled();
    });

    it('only offers services whose plan allows it', async () => {
      zones.findById.mockResolvedValue(accountZone);
      items.findLiveProvisionedWithActiveModule.mockResolvedValue([
        item({ subscription: { planId: 'p-no' } }),
        item({ id: 'item-2', subscriptionId: 'sub-2', subscription: { planId: 'p-yes' } }),
      ]);
      accounts.modesOfPlans.mockResolvedValue(
        new Map([
          ['p-no', 'prohibited'],
          ['p-yes', 'optional'],
        ]),
      );

      const services = await service.listAssignableServices('user-1', 'zone-1');

      expect(services.map((entry) => entry.subscriptionId)).toEqual(['sub-2']);
    });
  });

  describe('delete', () => {
    it('is refused while a service uses the domain', async () => {
      grants.findByZoneId.mockResolvedValue([grant()]);

      await expect(service.delete('user-1', 'zone-1')).rejects.toBeInstanceOf(ConflictException);
      expect(own.remove).not.toHaveBeenCalled();
    });

    it('is refused for domains an admin added', async () => {
      zones.findById.mockResolvedValue(zone({ createdBy: 'admin' }));

      await expect(service.delete('user-1', 'zone-1')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('assign', () => {
    const target = { subscriptionId: 'sub-1', itemId: 'item-1' };

    beforeEach(() => manager.assertAccess.mockResolvedValue({ limits: { defaultAccess: 'write' } }));

    it('checks the service as the caller', async () => {
      await service.assign('user-1', 'zone-1', target);

      expect(manager.assertAccess).toHaveBeenCalledWith('sub-1', 'item-1', { userId: 'user-1' });
      expect(manager.assignDomain).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 'zone-1' }), {
        access: 'write',
        origin: 'customer',
      });
    });

    it('keeps a read-only domain read-only on further services', async () => {
      grants.findByUserId.mockResolvedValue([grant({ access: 'read' })]);

      await service.assign('user-1', 'zone-1', { subscriptionId: 'sub-2', itemId: 'item-2' });

      expect(manager.assignDomain).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
        access: 'read',
        origin: 'customer',
      });
    });
  });
});
