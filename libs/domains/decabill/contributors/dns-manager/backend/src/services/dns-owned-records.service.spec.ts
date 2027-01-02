import type { DnsZoneGrantRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';

import {
  CUSTOMER,
  createDnsTestServices,
  type DnsTestServices,
  grant,
  mockOf,
  platformZone,
  ZONE_REF,
} from '../testing/dns-manager-services.testing';

describe('DnsOwnedRecordsService', () => {
  let provider: DnsTestServices['provider'];
  let grants: DnsTestServices['grants'];
  let owned: DnsTestServices['owned'];
  let ownedRecords: DnsTestServices['ownedRecords'];
  let service: DnsTestServices['service'];

  beforeEach(() => {
    ({ provider, grants, owned, ownedRecords, service } = createDnsTestServices());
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
      const view = await ownedRecords.ensureOwnedRecord(
        'sub-1',
        'item-1',
        owner,
        { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
        CUSTOMER,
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
        ownedRecords.ensureOwnedRecord(
          'sub-1',
          'item-1',
          owner,
          { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
          CUSTOMER,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      owned['listByZone'].mockResolvedValue([ownedRow]);

      await ownedRecords.ensureOwnedRecord(
        'sub-1',
        'item-1',
        owner,
        { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
        CUSTOMER,
      );

      expect(provider['createRecord']).not.toHaveBeenCalled();
      expect(provider['updateRecord']).not.toHaveBeenCalled();
    });

    it('refuses owned records in read-only grants for customers and invalid owners', async () => {
      grants['findByIdAndSubscriptionId'].mockResolvedValue(grant({ access: 'read' }));

      await expect(
        ownedRecords.ensureOwnedRecord(
          'sub-1',
          'item-1',
          owner,
          { grantId: 'grant-1', type: 'A', name: 'shop', content: '203.0.113.5' },
          CUSTOMER,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        ownedRecords.ensureOwnedRecord(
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
      owned['listByZone'].mockResolvedValue([ownedRow]);
      owned['findByZoneAndRecord'].mockResolvedValue(ownedRow);

      const [view] = await service.listRecords('sub-1', 'item-1', 'grant-1', CUSTOMER);

      expect(view?.owner).toEqual({ module: 'application-store', label: 'Application Store' });
      await expect(service.deleteRecord('sub-1', 'item-1', 'grant-1', 'rec-app', CUSTOMER)).rejects.toMatchObject({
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
      owned['listOwned'].mockResolvedValue([ownedRow, { ...ownedRow, id: 'own-2', recordId: 'rec-gone' }]);
      provider['getRecord'].mockImplementation(async (_ref: string, id: string) =>
        id === 'rec-app' ? appRecord : null,
      );

      await expect(ownedRecords.removeOwnedRecords('sub-1', { module: 'application-store' })).resolves.toBe(2);
      expect(provider['deleteRecord']).toHaveBeenCalledTimes(1);
      expect(owned['delete']).toHaveBeenCalledTimes(2);
    });
  });

  describe('whole domains', () => {
    const domain = () => platformZone({ id: 'zone-c', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' });
    const domainGrant = (overrides: Partial<DnsZoneGrantRecord> = {}) =>
      grant({ zoneId: 'zone-c', zone: domain(), scope: 'zone', label: '@', origin: 'customer', ...overrides });

    it('removes only unchanged app records when the service ends', async () => {
      const row = { id: 'o1', grantId: 'grant-1', recordId: 'r1', recordType: 'A', name: 'shop.example.org' };

      mockOf(owned, 'listOwnedByItem').mockResolvedValue([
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

      await ownedRecords.deleteOwnedRows('item-1', 'application-store');

      expect(mockOf(provider, 'deleteRecord').mock.calls).toEqual([[ZONE_REF, 'r1']]);
      expect(owned['deleteOwnedByItem']).toHaveBeenCalledWith('item-1', 'application-store');
    });
  });
});
