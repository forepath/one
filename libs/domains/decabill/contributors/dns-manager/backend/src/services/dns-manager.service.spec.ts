import type { DnsZoneGrantRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import {
  CUSTOMER,
  createDnsTestServices,
  type DnsTestServices,
  grant,
  mockOf,
  platformZone,
  ZONE_REF,
} from '../testing/dns-manager-services.testing';

describe('DnsManagerService', () => {
  let moduleRow: DnsTestServices['moduleRow'];
  let provider: DnsTestServices['provider'];
  let grants: DnsTestServices['grants'];
  let zones: DnsTestServices['zones'];
  let publish: DnsTestServices['publish'];
  let items: DnsTestServices['items'];
  let cleanups: DnsTestServices['cleanups'];
  let service: DnsTestServices['service'];

  beforeEach(() => {
    ({ moduleRow, provider, grants, zones, publish, items, cleanups, service } = createDnsTestServices());
  });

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

      const overview = await service.getOverview('sub-1', 'item-1', CUSTOMER);

      expect(overview.grants[0].writable).toBe(false);
      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, CUSTOMER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(provider['createRecord']).not.toHaveBeenCalled();
      await expect(service.listRecords('sub-1', 'item-1', 'grant-1', CUSTOMER)).resolves.toEqual([]);
      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, { asAdmin: true })).resolves.toBeDefined();
    });

    it('stays writable while all of them are', async () => {
      mockOf(grants, 'findByZoneId').mockResolvedValue([domain(), domain({ id: 'grant-2', subscriptionId: 'sub-2' })]);

      await expect(service.createRecord('sub-1', 'item-1', 'grant-1', input, CUSTOMER)).resolves.toBeDefined();
    });

    it('keeps a changed record that was waiting for its removal', async () => {
      mockOf(provider, 'getRecord').mockResolvedValue({
        id: 'r1',
        type: 'A',
        name: 'www.example.org',
        content: '192.0.2.9',
        ttl: 1,
      });

      await service.updateRecord('sub-1', 'item-1', 'grant-1', 'r1', input, CUSTOMER);
      expect(cleanups['deleteByRecord']).toHaveBeenCalledWith('zone-1', 'r1');

      cleanups['deleteByRecord'].mockClear();
      mockOf(provider, 'updateRecord').mockRejectedValue(new Error('down'));
      await expect(service.updateRecord('sub-1', 'item-1', 'grant-1', 'r1', input, CUSTOMER)).rejects.toBeDefined();
      expect(cleanups['deleteByRecord']).not.toHaveBeenCalled();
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

      const records = await service.listRecords('sub-1', 'item-1', 'grant-1', CUSTOMER);

      expect(records.map((record) => record.id)).toEqual(['r1', 'r2']);
      expect(records[1]?.relativeName).toBe('www');
    });

    it('creates records confined to the grant', async () => {
      await service.createRecord(
        'sub-1',
        'item-1',
        'grant-1',
        { type: 'a', name: 'www', content: '1.2.3.4' },
        CUSTOMER,
      );

      expect(provider['createRecord']).toHaveBeenCalledWith(ZONE_REF, {
        type: 'A',
        name: 'www.acme.spirde.com',
        content: '1.2.3.4',
        ttl: 1,
        proxied: false,
      });
      expect(publish).toHaveBeenCalledWith(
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
          CUSTOMER,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(provider['createRecord']).not.toHaveBeenCalled();
    });

    it('refuses NS records in subdomain grants (no sub-delegation)', async () => {
      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'NS', name: 'x', content: 'ns.evil.com' }, CUSTOMER),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses writes on read-only grants for customers, allows admins', async () => {
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(grant({ access: 'read' }));

      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, CUSTOMER),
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
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, CUSTOMER),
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
          CUSTOMER,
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
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'NS', name: '@', content: 'ns.evil.com' }, CUSTOMER),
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

      await service.deleteRecord('sub-1', 'item-1', 'grant-1', 'r2', CUSTOMER);

      expect(provider['deleteRecord']).toHaveBeenCalledWith(ZONE_REF, 'r2');
    });

    it('hides grants of other subscriptions', async () => {
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(null);

      await expect(service.listRecords('sub-1', 'item-1', 'grant-x', CUSTOMER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('whole domains', () => {
    const domain = () => platformZone({ id: 'zone-c', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' });
    const domainGrant = (overrides: Partial<DnsZoneGrantRecord> = {}) =>
      grant({ zoneId: 'zone-c', zone: domain(), scope: 'zone', label: '@', origin: 'customer', ...overrides });

    it('has no record quota in an own account', async () => {
      (moduleRow['addon'] as Record<string, unknown>)['configDefaultValues'] = { DNS_RECORD_QUOTA: '1' };
      mockOf(provider, 'listRecords').mockResolvedValue([
        { id: 'r1', type: 'A', name: 'example.org', content: '1.1.1.1', ttl: 1 },
      ]);
      mockOf(grants, 'findByIdAndSubscriptionId').mockResolvedValue(
        domainGrant({ zone: { ...domain(), customerDnsAccountId: 'acc-1' } }),
      );

      await expect(
        service.createRecord('sub-1', 'item-1', 'grant-1', { type: 'A', name: 'www', content: '1.2.3.4' }, CUSTOMER),
      ).resolves.toBeDefined();
    });

    it('offers only domains of the customer that are not assigned yet', async () => {
      mockOf(zones, 'findByOwner').mockResolvedValue([domain(), { ...domain(), id: 'zone-d', name: 'example.net' }]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([domainGrant()]);

      const overview = await service.getOverview('sub-1', 'item-1', CUSTOMER);

      expect(zones['findByOwner']).toHaveBeenCalledWith('user-1');
      expect(overview.availableDomains).toEqual([{ id: 'zone-d', name: 'example.net' }]);
    });
  });
});
