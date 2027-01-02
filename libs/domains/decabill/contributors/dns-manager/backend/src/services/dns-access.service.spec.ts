import { SubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { CUSTOMER, createDnsTestServices, type DnsTestServices, mockOf } from '../testing/dns-manager-services.testing';

describe('DnsAccessService', () => {
  let moduleRow: DnsTestServices['moduleRow'];
  let subscription: DnsTestServices['subscription'];
  let items: DnsTestServices['items'];
  let access: DnsTestServices['access'];

  beforeEach(() => {
    ({ moduleRow, subscription, items, access } = createDnsTestServices());
  });

  describe('access', () => {
    it('hides foreign subscriptions from customers', async () => {
      await expect(access.assertAccess('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('requires the active DNS Manager add-on', async () => {
      moduleRow['status'] = 'pending';

      await expect(access.assertAccess('sub-1', 'item-1', CUSTOMER)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('closes suspended services to customers but not to admins', async () => {
      mockOf(items, 'findByIdAndSubscriptionId').mockResolvedValue({ id: 'item-1', suspendedAt: new Date() });

      await expect(access.assertAccess('sub-1', 'item-1', CUSTOMER)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(access.assertAccess('sub-1', 'item-1', { asAdmin: true })).resolves.toBeDefined();
    });

    it('rejects non-live subscriptions', async () => {
      subscription.status = SubscriptionStatus.CANCELED;

      await expect(access.assertAccess('sub-1', 'item-1', CUSTOMER)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
