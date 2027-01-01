import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import type { DnsZoneGrantEntity } from '../../../dns/entities/dns-zone-grant.entity';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import { SubscriptionStatus } from '../../../entities/subscription.entity';
import { DNS_MANAGER_MODULE_KEY } from '../constants/dns-manager.constants';

import { DnsManagerService } from './dns-manager.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';
import { DnsRecordsService } from './dns-records.service';

/** Typed access to a mock of a mock map (no non-null assertions). */
function mockOf(map: Record<string, jest.Mock>, key: string): jest.Mock {
  const fn = map[key];

  if (!fn) {
    throw new Error(`Missing mock ${key}`);
  }

  return fn;
}

const ZONE_REF = '0123456789abcdef0123456789abcdef';

function platformZone(overrides: Partial<DnsZoneEntity> = {}): DnsZoneEntity {
  return {
    id: 'zone-1',
    tenantId: 'default',
    name: 'spirde.com',
    kind: 'platform',
    providerType: 'cloudflare',
    providerZoneRef: ZONE_REF,
    status: 'active',
    nameservers: [],
    isServiceHostnameZone: true,
    allowCustomerSubdomains: true,
    ownerUserId: null,
    createdAtProvider: false,
    customerDnsAccountId: null,
    createdBy: 'admin',
    activatedAt: null,
    expiryWarnedAt: null,
    description: null,
    lastVerifiedAt: null,
    lastCheckedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function grant(overrides: Partial<DnsZoneGrantEntity> = {}): DnsZoneGrantEntity {
  return {
    id: 'grant-1',
    tenantId: 'default',
    subscriptionId: 'sub-1',
    zoneId: 'zone-1',
    zone: platformZone(),
    scope: 'subdomain',
    label: 'acme',
    access: 'write',
    origin: 'custom',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('DnsManagerService', () => {
  let subscription: { id: string; userId: string; planId: string; status: SubscriptionStatus };
  let moduleRow: Record<string, unknown>;
  let provider: Record<string, jest.Mock>;
  let grants: Record<string, jest.Mock>;
  let zones: Record<string, jest.Mock>;
  let planZones: Record<string, jest.Mock>;
  let reserved: Record<string, jest.Mock>;
  let holds: Record<string, jest.Mock>;
  let zonesService: Record<string, jest.Mock>;
  let notifications: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let owned: Record<string, jest.Mock>;
  let accounts: Record<string, jest.Mock>;
  let cleanups: Record<string, jest.Mock>;
  let service: DnsManagerService;

  beforeEach(() => {
    subscription = { id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: SubscriptionStatus.ACTIVE };
    moduleRow = {
      status: 'active',
      addon: { implementationType: 'module', moduleKey: DNS_MANAGER_MODULE_KEY, configDefaultValues: {} },
      configSnapshot: { DNS_RECORD_QUOTA: '999' },
    };
    provider = {
      getDisplayName: jest.fn().mockReturnValue('Cloudflare'),
      getCapabilities: jest.fn().mockReturnValue({
        recordTypes: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'],
        zoneCreation: true,
        proxied: true,
      }),
      getType: jest.fn().mockReturnValue('cloudflare'),
      isConfigured: jest.fn().mockReturnValue(true),
      listRecords: jest.fn().mockResolvedValue([]),
      getRecord: jest.fn(),
      createRecord: jest.fn(async (_ref, input) => ({ id: 'rec-new', ...input })),
      updateRecord: jest.fn(async (_ref, id, input) => ({ id, ...input })),
      deleteRecord: jest.fn().mockResolvedValue(undefined),
      findZoneByName: jest.fn().mockResolvedValue(null),
    };
    grants = {
      findBySubscriptionId: jest.fn().mockResolvedValue([grant()]),
      findByIdAndSubscriptionId: jest.fn().mockResolvedValue(grant()),
      findByIdAndSubscriptionIdOrThrow: jest.fn().mockResolvedValue(grant()),
      findByZoneId: jest.fn().mockResolvedValue([]),
      findByZoneIdWithSubscription: jest.fn().mockResolvedValue([]),
      existsByZoneAndSubscription: jest.fn().mockResolvedValue(false),
      existsByZoneAndLabel: jest.fn().mockResolvedValue(false),
      countBySubscriptionAndScope: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (data) => ({ id: 'grant-new', createdAt: new Date(), ...data })),
      save: jest.fn(async (g) => g),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    zones = {
      findAll: jest.fn().mockResolvedValue([platformZone()]),
      findById: jest.fn().mockResolvedValue(platformZone()),
      findByIdOrThrow: jest.fn().mockResolvedValue(platformZone()),
      delete: jest.fn(),
      findByOwner: jest.fn().mockResolvedValue([]),
      countByOwner: jest.fn().mockResolvedValue(0),
    };
    planZones = {
      findByPlanId: jest.fn().mockResolvedValue([]),
      findByPlanAndZone: jest.fn().mockResolvedValue(null),
    };
    reserved = { existsByHostname: jest.fn().mockResolvedValue(false) };
    holds = {
      findActive: jest.fn().mockResolvedValue(null),
      replace: jest.fn(async (data) => data),
      release: jest.fn(),
    };
    zonesService = {
      requireConfiguredProvider: jest.fn().mockReturnValue(provider),
      providerForZone: jest.fn().mockResolvedValue(provider),
      requireProviderOrNull: jest.fn().mockReturnValue(provider),
      defaultProviderType: jest.fn().mockReturnValue('cloudflare'),
      create: jest.fn(async (input) =>
        platformZone({
          id: 'zone-c',
          kind: 'customer',
          name: input.name,
          isServiceHostnameZone: false,
          allowCustomerSubdomains: false,
          createdAtProvider: true,
        }),
      ),
      deleteAtProvider: jest.fn(),
    };
    notifications = { publishDnsZone: jest.fn(), publishDnsZoneGrant: jest.fn(), publishDnsRecord: jest.fn() };
    items = {
      findByIdAndSubscriptionId: jest.fn().mockResolvedValue({ id: 'item-1', suspendedAt: null }),
      hasSuspendedItem: jest.fn().mockResolvedValue(false),
      findLiveProvisionedWithActiveModule: jest.fn().mockResolvedValue([]),
    };

    owned = {
      findByZone: jest.fn().mockResolvedValue([]),
      findByZoneAndRecord: jest.fn().mockResolvedValue(null),
      findOwned: jest.fn().mockResolvedValue([]),
      findByGrant: jest.fn().mockResolvedValue([]),
      findOwnedByItem: jest.fn().mockResolvedValue([]),
      create: jest.fn(async (data) => ({ id: 'own-1', createdAt: new Date(), ...data })),
      delete: jest.fn(),
      deleteOwnedByItem: jest.fn(),
    };

    accounts = {
      modeOfPlan: jest.fn().mockResolvedValue('prohibited'),
      requireUsable: jest.fn().mockResolvedValue({ id: 'acc-1', providerType: 'cloudflare', userId: 'user-1' }),
      isAvailable: jest.fn().mockResolvedValue(true),
    };
    cleanups = { add: jest.fn(), deleteByRecord: jest.fn() };
    const registry = {
      has: jest.fn().mockReturnValue(true),
      get: jest.fn((key: string) => (key === 'application-store' ? { displayName: 'Application Store' } : undefined)),
    };
    const records = new DnsRecordsService(registry as never, notifications as never, owned as never, cleanups as never);
    const ownDomains = new DnsOwnDomainsService(
      zones as never,
      planZones as never,
      {} as never,
      items as never,
      {} as never,
      {} as never,
      zonesService as never,
      notifications as never,
      accounts as never,
    );

    service = new DnsManagerService(
      { findByIdOrThrow: jest.fn().mockResolvedValue(subscription) } as never,
      items as never,
      { findActiveBySubscriptionId: jest.fn().mockResolvedValue([moduleRow]) } as never,
      registry as never,
      zones as never,
      grants as never,
      planZones as never,
      reserved as never,
      zonesService as never,
      notifications as never,
      holds as never,
      records,
      ownDomains,
      accounts as never,
      cleanups as never,
      owned as never,
    );
  });

  const customer = { userId: 'user-1' };

  describe('a domain used by several services', () => {
    const domain = (overrides: object = {}) =>
      grant({ scope: 'zone', label: '@', zone: platformZone({ kind: 'customer', name: 'example.org' }), ...overrides });
    const input = { type: 'A', name: 'www', content: '192.0.2.1' };

    beforeEach(() => {
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([domain()]);
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(domain());
    });

    it.each([
      ['read-only', 'read', false],
      ['suspended', 'write', true],
    ])('cannot be changed through one service while it is %s on another', async (_label, access, suspended) => {
      mockOf(grants, 'findByZoneId').mockResolvedValue([
        domain(),
        domain({ id: 'grant-2', subscriptionId: 'sub-2', access }),
      ]);
      mockOf(items, 'hasSuspendedItem').mockImplementation(async (id) => suspended && id === 'sub-2');

      const overview = await service.getOverview('sub-1', 'item-1', customer);

      expect(overview.grants[0].writable).toBe(false);
      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, customer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(provider['createRecord']).not.toHaveBeenCalled();
      await expect(service.listRecords('sub-1', 'item-1', 'grant-1', customer)).resolves.toEqual([]);
      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, { asAdmin: true })).resolves.toBeDefined();
    });

    it('stays writable while all of them are', async () => {
      mockOf(grants, 'findByZoneId').mockResolvedValue([domain(), domain({ id: 'grant-2', subscriptionId: 'sub-2' })]);

      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, customer)).resolves.toBeDefined();
    });

    it('keeps a changed record that was waiting for its removal', async () => {
      mockOf(provider, 'getRecord').mockResolvedValue({
        id: 'r1',
        type: 'A',
        name: 'www.example.org',
        content: '192.0.2.9',
        ttl: 1,
      });

      await service.updateRecord('sub-1', 'item-1', 'grant-1', 'r1', input, customer);
      expect(cleanups['deleteByRecord']).toHaveBeenCalledWith(domain().zone.id, 'r1');

      cleanups['deleteByRecord'].mockClear();
      mockOf(provider, 'updateRecord').mockRejectedValue(new Error('down'));
      await expect(service.updateRecord('sub-1', 'item-1', 'grant-1', 'r1', input, customer)).rejects.toBeDefined();
      expect(cleanups['deleteByRecord']).not.toHaveBeenCalled();
    });
  });

  describe('access', () => {
    it('hides foreign subscriptions from customers', async () => {
      await expect(service.getOverview('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('requires the active DNS Manager add-on', async () => {
      moduleRow['status'] = 'pending';

      await expect(service.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('closes suspended services to customers but not to admins', async () => {
      mockOf(items, 'findByIdAndSubscriptionId').mockResolvedValue({ id: 'item-1', suspendedAt: new Date() });

      await expect(service.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.getOverview('sub-1', 'item-1', { asAdmin: true })).resolves.toBeDefined();
    });

    it('rejects non-live subscriptions', async () => {
      subscription.status = SubscriptionStatus.CANCELED;

      await expect(service.getOverview('sub-1', 'item-1', customer)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('records', () => {
    it('lists only records inside the grant root', async () => {
      mockOf(provider, 'listRecords').mockResolvedValue([
        { id: 'r1', type: 'A', name: 'acme.spirde.com', content: '1.1.1.1', ttl: 1 },
        { id: 'r2', type: 'A', name: 'www.acme.spirde.com', content: '1.1.1.1', ttl: 1 },
        { id: 'r3', type: 'A', name: 'other.spirde.com', content: '1.1.1.1', ttl: 1 },
        { id: 'r4', type: 'A', name: 'evilacme.spirde.com', content: '1.1.1.1', ttl: 1 },
      ]);

      const records = await service.listRecords('sub-1', 'item-1', 'grant-1', customer);

      expect(records.map((record) => record.id)).toEqual(['r1', 'r2']);
      expect(records[1]?.relativeName).toBe('www');
    });

    it('creates records confined to the grant', async () => {
      await service.createRecord(
        'sub-1',
        'item-1',
        'grant-1',
        { type: 'a', name: 'www', content: '1.2.3.4' },
        customer,
      );

      expect(provider['createRecord']).toHaveBeenCalledWith(ZONE_REF, {
        type: 'A',
        name: 'www.acme.spirde.com',
        content: '1.2.3.4',
        ttl: 1,
        proxied: false,
      });
      expect(notifications['publishDnsRecord']).toHaveBeenCalledWith(
        'dns_zone.record.created',
        expect.not.objectContaining({ content: expect.anything() }),
      );
    });

    it('refuses names outside the grant', async () => {
      await expect(
        service.createRecord(
          'sub-1',
          'item-1',
          'grant-1',
          { type: 'A', name: 'victim.spirde.com.', content: '1.2.3.4' },
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(provider['createRecord']).not.toHaveBeenCalled();
    });

    it('refuses NS records in subdomain grants (no sub-delegation)', async () => {
      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'NS', name: 'x', content: 'ns.evil.com' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses writes on read-only grants for customers, allows admins', async () => {
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(grant({ access: 'read' }));

      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.createRecord(
          'sub-1',
          'item-1',
          'grant-1',
          { type: 'A', name: 'www', content: '1.2.3.4' },
          { asAdmin: true },
        ),
      ).resolves.toBeDefined();
    });

    it('enforces the record quota from the catalog add-on (not the order snapshot)', async () => {
      (moduleRow['addon'] as Record<string, unknown>)['configDefaultValues'] = { DNS_RECORD_QUOTA: '1' };
      mockOf(provider, 'listRecords').mockResolvedValue([
        { id: 'r1', type: 'A', name: 'acme.spirde.com', content: '1.1.1.1', ttl: 1 },
      ]);

      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, customer),
      ).rejects.toThrow('record limit');
    });

    it('re-reads records before update and refuses records of other names (IDOR)', async () => {
      mockOf(provider, 'getRecord').mockResolvedValue({
        id: 'r9',
        type: 'A',
        name: 'victim.spirde.com',
        content: '1.1.1.1',
        ttl: 1,
      });

      await expect(
        service.updateRecord(
          'sub-1',
          'item-1',
          'grant-1',
          'r9',
          { type: 'A', name: 'www', content: '1.2.3.4' },
          customer,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.deleteRecord('sub-1', 'item-1', 'grant-1', 'r9', { asAdmin: true })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(provider['updateRecord']).not.toHaveBeenCalled();
      expect(provider['deleteRecord']).not.toHaveBeenCalled();
    });

    it('protects the zone apex NS / SOA of customer zones', async () => {
      const zone = platformZone({ id: 'zone-c', name: 'customer.example', kind: 'customer' });

      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(
        grant({ scope: 'zone', label: '@', zone, zoneId: zone.id }),
      );
      mockOf(provider, 'getRecord').mockResolvedValue({
        id: 'ns1',
        type: 'NS',
        name: 'customer.example',
        content: 'a.ns',
        ttl: 1,
      });

      await expect(service.deleteRecord('sub-1', 'item-1', 'grant-1', 'ns1', { asAdmin: true })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'NS', name: '@', content: 'ns.evil.com' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('deletes records of the grant', async () => {
      mockOf(provider, 'getRecord').mockResolvedValue({
        id: 'r2',
        type: 'TXT',
        name: 'www.acme.spirde.com',
        content: 'x',
        ttl: 1,
      });

      await service.deleteRecord('sub-1', 'item-1', 'grant-1', 'r2', customer);

      expect(provider['deleteRecord']).toHaveBeenCalledWith(ZONE_REF, 'r2');
    });

    it('hides grants of other subscriptions', async () => {
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(null);

      await expect(service.listRecords('sub-1', 'item-1', 'grant-x', customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('subdomains', () => {
    beforeEach(() => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom_or_generated',
      });
    });

    it('claims a custom label of an offered zone', async () => {
      const view = await service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'Shop' }, customer);

      expect(view.root).toBe('shop.spirde.com');
      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'shop', origin: 'custom', access: 'write' }),
      );
    });

    it('refuses zones the plan does not offer', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue(null);

      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-2', label: 'shop' }, customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('respects the label mode', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'generated',
      });
      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom',
      });
      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', generate: true }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses taken labels, also generated service host names', async () => {
      mockOf(reserved, 'existsByHostname').mockResolvedValue(true);

      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('generates a held label without creating anything', async () => {
      const suggestion = await service.suggestSubdomain('sub-1', 'item-1', { zoneId: 'zone-1' }, customer);

      expect(suggestion.name).toBe(`${suggestion.label}.spirde.com`);
      expect(holds['replace']).toHaveBeenCalledWith(
        expect.objectContaining({ zoneId: 'zone-1', label: suggestion.label, subscriptionId: 'sub-1' }),
      );
      expect(grants['create']).not.toHaveBeenCalled();
      expect(provider['createRecord']).not.toHaveBeenCalled();
    });

    it('refuses to generate in custom-only zones', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom',
      });

      await expect(service.suggestSubdomain('sub-1', 'item-1', { zoneId: 'zone-1' }, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('claims an own held label as generated, also in generated-only zones, and releases the hold', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'generated',
      });
      mockOf(holds, 'findActive').mockResolvedValue({ subscriptionId: 'sub-1' });

      await service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'brave-otter-ab12c' }, customer);

      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'brave-otter-ab12c', origin: 'generated' }),
      );
      expect(holds['release']).toHaveBeenCalledWith('zone-1', 'brave-otter-ab12c', 'sub-1');
    });

    it('treats labels held by another service as taken', async () => {
      mockOf(holds, 'findActive').mockResolvedValue({ subscriptionId: 'sub-other' });

      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'brave-otter-ab12c' }, customer),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(grants['create']).not.toHaveBeenCalled();
    });

    it('refuses reserved labels', async () => {
      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'www' }, customer),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('enforces the subdomain limit for customers', async () => {
      mockOf(grants, 'countBySubscriptionAndScope').mockResolvedValue(3);

      await expect(
        service.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, customer),
      ).rejects.toThrow('subdomain limit');
    });

    it('purges subdomain records when a grant is released', async () => {
      mockOf(provider, 'listRecords').mockResolvedValue([
        { id: 'r1', type: 'A', name: 'www.acme.spirde.com', content: '1.1.1.1', ttl: 1 },
        { id: 'r2', type: 'A', name: 'acmex.spirde.com', content: '1.1.1.1', ttl: 1 },
      ]);

      await service.removeGrant('sub-1', 'item-1', 'grant-1', customer);

      expect(provider['deleteRecord']).toHaveBeenCalledTimes(1);
      expect(provider['deleteRecord']).toHaveBeenCalledWith(ZONE_REF, 'r1');
      expect(grants['delete']).toHaveBeenCalledWith('grant-1');
    });

    it('keeps admin-assigned grants out of customer removal', async () => {
      mockOf(grants, 'findByIdAndSubscriptionIdOrThrow').mockResolvedValue(grant({ origin: 'admin' }));

      await expect(service.removeGrant('sub-1', 'item-1', 'grant-1', customer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('creates generated subdomains on add-on activation (idempotent)', async () => {
      mockOf(planZones, 'findByPlanId').mockResolvedValue([
        { zoneId: 'zone-1', zone: platformZone(), labelMode: 'generated' },
      ]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([]);

      await service.provisionForSubscription('sub-1');
      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'generated', scope: 'subdomain' }),
      );

      mockOf(grants, 'create').mockClear();
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([grant({ origin: 'generated' })]);
      await service.provisionForSubscription('sub-1');
      expect(grants['create']).not.toHaveBeenCalled();
    });
  });

  describe('customer zones', () => {
    it('is disabled unless the add-on allows it', async () => {
      await expect(
        service.addCustomerZone('sub-1', 'item-1', { name: 'example.org' }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    describe('when allowed', () => {
      beforeEach(() => {
        (moduleRow['addon'] as Record<string, unknown>)['configDefaultValues'] = { DNS_ALLOW_CUSTOMER_ZONES: 'true' };
      });

      it('creates the zone at the provider and grants it', async () => {
        const view = await service.addCustomerZone('sub-1', 'item-1', { name: 'Example.org' }, customer);

        expect(zonesService['create']).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'example.org',
            kind: 'customer',
            createAtProvider: true,
            ownerUserId: 'user-1',
          }),
        );
        expect(view.scope).toBe('zone');
      });

      it('never overlaps managed zones', async () => {
        await expect(
          service.addCustomerZone('sub-1', 'item-1', { name: 'x.spirde.com' }, customer),
        ).rejects.toBeInstanceOf(ConflictException);
        await expect(service.addCustomerZone('sub-1', 'item-1', { name: 'com.' }, customer)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      });

      it('never adopts a zone that already exists at the provider', async () => {
        mockOf(provider, 'findZoneByName').mockResolvedValue({
          ref: ZONE_REF,
          name: 'example.org',
          status: 'active',
          nameservers: [],
        });

        await expect(
          service.addCustomerZone('sub-1', 'item-1', { name: 'example.org' }, customer),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(zonesService['create']).not.toHaveBeenCalled();
      });
    });
  });

  describe('whole domains', () => {
    const domain = () => platformZone({ id: 'zone-c', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' });
    const domainGrant = (overrides: Partial<DnsZoneGrantEntity> = {}) =>
      grant({ zoneId: 'zone-c', zone: domain(), scope: 'zone', label: '@', origin: 'customer', ...overrides });

    it('takes a domain off a service and keeps the domain and its records', async () => {
      mockOf(grants, 'findByIdAndSubscriptionIdOrThrow').mockResolvedValue(domainGrant());

      await service.removeGrant('sub-1', 'item-1', 'grant-1', customer);

      expect(grants['delete']).toHaveBeenCalledWith('grant-1');
      expect(zonesService['deleteAtProvider']).not.toHaveBeenCalled();
      expect(zones['delete']).not.toHaveBeenCalled();
      expect(provider['deleteRecord']).not.toHaveBeenCalled();
    });

    it('keeps the assignment while an app has records in the domain, for customers and admins', async () => {
      mockOf(owned, 'findByGrant').mockResolvedValue([{ ownerModule: 'application-store', name: 'shop.example.org' }]);

      for (const actor of [customer, { asAdmin: true }]) {
        await expect(service.unassignDomain(domainGrant(), actor)).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'DNS_DOMAIN_USED_BY_ADDON', name: 'shop.example.org' }),
        });
      }

      expect(grants['delete']).not.toHaveBeenCalled();
    });

    it('refuses customers while suspended, for admin assignments and for domains set to read-only', async () => {
      await expect(service.unassignDomain(domainGrant({ origin: 'admin' }), customer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.unassignDomain(domainGrant({ access: 'read' }), customer)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'DNS_DOMAIN_READ_ONLY' }),
      });
      mockOf(items, 'hasSuspendedItem').mockResolvedValue(true);
      await expect(service.unassignDomain(domainGrant(), customer)).rejects.toBeInstanceOf(ForbiddenException);
      expect(grants['delete']).not.toHaveBeenCalled();
    });

    it('never assigns a domain of another customer', async () => {
      const ctx = await service.assertAccess('sub-1', 'item-1', { asAdmin: true });

      await expect(
        service.assignDomain(ctx, { ...domain(), ownerUserId: 'user-2' }, { access: 'write', origin: 'admin' }),
      ).rejects.toBeInstanceOf(ConflictException);
      mockOf(grants, 'findByZoneIdWithSubscription').mockResolvedValue([
        domainGrant({ subscriptionId: 'sub-9', subscription: { userId: 'user-2' } as never }),
      ]);
      await expect(
        service.assignDomain(ctx, { ...domain(), ownerUserId: null }, { access: 'write', origin: 'admin' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(grants['create']).not.toHaveBeenCalled();
    });

    it('assigns a domain to a second service of the same customer, once per service', async () => {
      const ctx = await service.assertAccess('sub-1', 'item-1', customer);

      mockOf(grants, 'findByZoneIdWithSubscription').mockResolvedValue([
        domainGrant({ subscriptionId: 'sub-2', subscription: { userId: 'user-1' } as never }),
      ]);
      await expect(service.assignDomain(ctx, domain(), { access: 'write', origin: 'customer' })).resolves.toMatchObject(
        { scope: 'zone', zoneId: 'zone-c' },
      );

      mockOf(grants, 'existsByZoneAndSubscription').mockResolvedValue(true);
      await expect(service.assignDomain(ctx, domain(), { access: 'write', origin: 'customer' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('removes only unchanged app records when the service ends', async () => {
      const row = { id: 'o1', grantId: 'grant-1', recordId: 'r1', recordType: 'A', name: 'shop.example.org' };

      mockOf(owned, 'findOwnedByItem').mockResolvedValue([
        { ...row, grant: domainGrant() },
        { ...row, id: 'o2', recordId: 'r2', grant: domainGrant() },
      ]);
      mockOf(provider, 'getRecord').mockImplementation(async (_ref: string, id: string) => ({
        id,
        type: 'A',
        name: id === 'r1' ? 'shop.example.org' : 'renamed.example.org',
        content: '1.1.1.1',
        ttl: 1,
      }));

      await service.deleteOwnedRows('item-1', 'application-store');

      expect(mockOf(provider, 'deleteRecord').mock.calls).toEqual([[ZONE_REF, 'r1']]);
      expect(owned['deleteOwnedByItem']).toHaveBeenCalledWith('item-1', 'application-store');
    });

    it('keeps records it could not remove for a later attempt and still ends the service', async () => {
      const row = { id: 'o1', grantId: 'grant-1', recordId: 'r1', recordType: 'A', name: 'shop.example.org' };

      mockOf(owned, 'findByGrant').mockResolvedValue([{ ...row, grant: domainGrant() }]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([domainGrant()]);
      mockOf(zonesService, 'providerForZone').mockRejectedValue(new Error('rejected'));

      await service.teardownForSubscription('sub-1');

      expect(cleanups['add']).toHaveBeenCalledWith('zone-c', expect.objectContaining({ recordId: 'r1' }));
      expect(grants['delete']).toHaveBeenCalledWith('grant-1');
    });

    describe('hosting allowed by the plan', () => {
      const inAccount = () => ({ ...domain(), customerDnsAccountId: 'acc-1' });

      it.each([
        ['prohibited', 'account', 'DNS_ACCOUNT_PROHIBITED'],
        ['required', 'operator', 'DNS_ACCOUNT_REQUIRED'],
        ['optional', 'account', null],
        ['optional', 'operator', null],
        ['required', 'account', null],
        ['prohibited', 'operator', null],
      ])('%s: domain at the %s', async (mode, hosting, errorCode) => {
        mockOf(accounts, 'modeOfPlan').mockResolvedValue(mode);
        const zone = hosting === 'account' ? inAccount() : domain();

        for (const actor of [customer, { asAdmin: true }]) {
          const ctx = await service.assertAccess('sub-1', 'item-1', actor);
          const result = service.assignDomain(ctx, zone, { access: 'write', origin: 'customer' });

          if (errorCode) {
            await expect(result).rejects.toMatchObject({ response: expect.objectContaining({ code: errorCode }) });
          } else {
            await expect(result).resolves.toBeDefined();
          }
        }
      });

      it('only offers matching domains and adds new ones with an account of the same customer', async () => {
        mockOf(accounts, 'modeOfPlan').mockResolvedValue('required');
        mockOf(zones, 'findByOwner').mockResolvedValue([domain(), { ...inAccount(), id: 'zone-a', name: 'a.net' }]);
        mockOf(grants, 'findBySubscriptionId').mockResolvedValue([]);
        const overview = await service.getOverview('sub-1', 'item-1', customer);

        expect(overview.dnsAccountMode).toBe('required');
        expect(overview.availableDomains).toEqual([{ id: 'zone-a', name: 'a.net' }]);

        // Not allowed at the operator (setting off), but in the own account.
        await expect(service.addCustomerZone('sub-1', 'item-1', { name: 'n.org' }, customer)).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'DNS_ACCOUNT_REQUIRED' }),
        });
        await service.addCustomerZone('sub-1', 'item-1', { name: 'n.org', dnsAccountId: 'acc-1' }, customer);
        expect(accounts['requireUsable']).toHaveBeenCalledWith('user-1', 'acc-1');
      });
    });

    it('has no record quota in an own account', async () => {
      (moduleRow['addon'] as Record<string, unknown>)['configDefaultValues'] = { DNS_RECORD_QUOTA: '1' };
      mockOf(provider, 'listRecords').mockResolvedValue([
        { id: 'r1', type: 'A', name: 'example.org', content: '1.1.1.1', ttl: 1 },
      ]);
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(
        domainGrant({ zone: { ...domain(), customerDnsAccountId: 'acc-1' } }),
      );

      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, customer),
      ).resolves.toBeDefined();
    });

    it('offers only domains of the customer that are not assigned yet', async () => {
      mockOf(zones, 'findByOwner').mockResolvedValue([domain(), { ...domain(), id: 'zone-d', name: 'example.net' }]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([domainGrant()]);

      const overview = await service.getOverview('sub-1', 'item-1', customer);

      expect(zones['findByOwner']).toHaveBeenCalledWith('user-1');
      expect(overview.availableDomains).toEqual([{ id: 'zone-d', name: 'example.net' }]);
    });
  });

  describe('owned records', () => {
    const owner = { module: 'application-store', ref: 'inst-1' };
    const appRecord = { id: 'rec-app', type: 'A', name: 'shop.acme.spirde.com', content: '203.0.113.5', ttl: 1 };
    const ownedRow = {
      id: 'own-1',
      grantId: 'grant-1',
      recordId: 'rec-app',
      recordType: 'A',
      name: 'shop.acme.spirde.com',
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
    };

    it('creates an owned record for the customer and marks it', async () => {
      const view = await service.ensureOwnedRecord(
        'sub-1',
        'item-1',
        owner,
        { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
        customer,
      );

      expect(provider['createRecord']).toHaveBeenCalledWith(
        ZONE_REF,
        expect.objectContaining({ type: 'A', name: 'shop.acme.spirde.com', content: '203.0.113.5', proxied: false }),
      );
      expect(owned['create']).toHaveBeenCalledWith(
        expect.objectContaining({ grantId: 'grant-1', recordId: 'rec-new', ownerModule: 'application-store' }),
      );
      expect(view.owner).toEqual({ module: 'application-store', label: 'Application Store' });
    });

    it('never takes over foreign records and keeps its own idempotent', async () => {
      provider['listRecords'].mockResolvedValue([appRecord]);

      await expect(
        service.ensureOwnedRecord(
          'sub-1',
          'item-1',
          owner,
          { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
          customer,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      owned['findByZone'].mockResolvedValue([ownedRow]);

      await service.ensureOwnedRecord(
        'sub-1',
        'item-1',
        owner,
        { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
        customer,
      );

      expect(provider['createRecord']).not.toHaveBeenCalled();
      expect(provider['updateRecord']).not.toHaveBeenCalled();
    });

    it('refuses owned records in read-only grants for customers and invalid owners', async () => {
      grants['findByIdAndSubscriptionId'].mockResolvedValue(grant({ access: 'read' }));

      await expect(
        service.ensureOwnedRecord(
          'sub-1',
          'item-1',
          owner,
          { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
          customer,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.ensureOwnedRecord(
          'sub-1',
          'item-1',
          { module: 'dns-manager', ref: 'x' },
          { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
          { asAdmin: true },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('lists owned records read-only and refuses DNS Manager changes to them', async () => {
      provider['listRecords'].mockResolvedValue([appRecord]);
      provider['getRecord'].mockResolvedValue(appRecord);
      owned['findByZone'].mockResolvedValue([ownedRow]);
      owned['findByZoneAndRecord'].mockResolvedValue(ownedRow);

      const [view] = await service.listRecords('sub-1', 'item-1', 'grant-1', customer);

      expect(view?.owner).toEqual({ module: 'application-store', label: 'Application Store' });
      await expect(service.deleteRecord('sub-1', 'item-1', 'grant-1', 'rec-app', customer)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'DNS_RECORD_OWNED_BY_MODULE' }),
      });
      await expect(
        service.updateRecord(
          'sub-1',
          'item-1',
          'grant-1',
          'rec-app',
          { type: 'A', content: '1.2.3.4' },
          { asAdmin: true },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(provider['deleteRecord']).not.toHaveBeenCalled();
    });

    it('removes the owner records at the provider and drops rows of records already gone', async () => {
      owned['findOwned'].mockResolvedValue([ownedRow, { ...ownedRow, id: 'own-2', recordId: 'rec-gone' }]);
      provider['getRecord'].mockImplementation(async (_ref: string, id: string) =>
        id === 'rec-app' ? appRecord : null,
      );

      await expect(service.removeOwnedRecords('sub-1', { module: 'application-store' })).resolves.toBe(2);
      expect(provider['deleteRecord']).toHaveBeenCalledTimes(1);
      expect(owned['delete']).toHaveBeenCalledTimes(2);
    });
  });
});
