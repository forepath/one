import type { DnsZoneGrantRecord } from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException } from '@nestjs/common';

import {
  CUSTOMER,
  createDnsTestServices,
  type DnsTestServices,
  grant,
  mockOf,
  platformZone,
  ZONE_REF,
} from '../testing/dns-manager-services.testing';

describe('DnsGrantsService', () => {
  let provider: DnsTestServices['provider'];
  let grants: DnsTestServices['grants'];
  let zones: DnsTestServices['zones'];
  let zonesService: DnsTestServices['zonesService'];
  let owned: DnsTestServices['owned'];
  let cleanups: DnsTestServices['cleanups'];
  let grantsService: DnsTestServices['grantsService'];

  beforeEach(() => {
    ({ provider, grants, zones, zonesService, owned, cleanups, grantsService } = createDnsTestServices());
  });

  it('purges subdomain records when a grant is released', async () => {
    mockOf(provider, 'listRecords').mockResolvedValue([
      { id: 'r1', type: 'A', name: 'www.acme.spirde.com', content: '1.1.1.1', ttl: 1 },
      { id: 'r2', type: 'A', name: 'acmex.spirde.com', content: '1.1.1.1', ttl: 1 },
    ]);

    await grantsService.removeGrant('sub-1', 'item-1', 'grant-1', CUSTOMER);

    expect(provider['deleteRecord']).toHaveBeenCalledTimes(1);
    expect(provider['deleteRecord']).toHaveBeenCalledWith(ZONE_REF, 'r1');
    expect(grants['delete']).toHaveBeenCalledWith('grant-1');
  });

  it('keeps admin-assigned grants out of customer removal', async () => {
    mockOf(grants, 'findByIdAndSubscriptionIdOrThrow').mockResolvedValue(grant({ origin: 'admin' }));

    await expect(grantsService.removeGrant('sub-1', 'item-1', 'grant-1', CUSTOMER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  describe('whole domains', () => {
    const domain = () => platformZone({ id: 'zone-c', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' });
    const domainGrant = (overrides: Partial<DnsZoneGrantRecord> = {}) =>
      grant({ zoneId: 'zone-c', zone: domain(), scope: 'zone', label: '@', origin: 'customer', ...overrides });

    it('takes a domain off a service and keeps the domain and its records', async () => {
      mockOf(grants, 'findByIdAndSubscriptionIdOrThrow').mockResolvedValue(domainGrant());

      await grantsService.removeGrant('sub-1', 'item-1', 'grant-1', CUSTOMER);

      expect(grants['delete']).toHaveBeenCalledWith('grant-1');
      expect(zonesService['deleteAtProvider']).not.toHaveBeenCalled();
      expect(zones['delete']).not.toHaveBeenCalled();
      expect(provider['deleteRecord']).not.toHaveBeenCalled();
    });

    it('keeps records it could not remove for a later attempt and still ends the service', async () => {
      const row = { id: 'o1', grantId: 'grant-1', recordId: 'r1', recordType: 'A', name: 'shop.example.org' };

      mockOf(owned, 'listByGrant').mockResolvedValue([{ ...row, grant: domainGrant() }]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([domainGrant()]);
      mockOf(zonesService, 'providerForZone').mockRejectedValue(new Error('rejected'));

      await grantsService.teardownForSubscription('sub-1');

      expect(cleanups['add']).toHaveBeenCalledWith('zone-c', expect.objectContaining({ recordId: 'r1' }));
      expect(grants['delete']).toHaveBeenCalledWith('grant-1');
    });
  });
});
