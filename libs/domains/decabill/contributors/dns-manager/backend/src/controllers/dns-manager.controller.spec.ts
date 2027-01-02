import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';

import { DnsManagerController } from './dns-manager.controller';

const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const ACTOR = { userId: 'customer-1' };

describe('DnsManagerController', () => {
  const dnsManager = {
    getOverview: jest.fn(),
    listRecords: jest.fn(),
    createRecord: jest.fn(),
    updateRecord: jest.fn(),
    deleteRecord: jest.fn(),
  };
  const subdomains = { claimSubdomain: jest.fn(), suggestSubdomain: jest.fn() };
  const assignments = { addCustomerZone: jest.fn() };
  const grants = { removeGrant: jest.fn() };
  const controller = new DnsManagerController(
    dnsManager as never,
    subdomains as never,
    assignments as never,
    grants as never,
  );
  const dto = { name: 'example.org', dnsAccountId: 'account-1', access: 'read' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the signed-in customer', async () => {
    await controller.overview('subscriptionId', 'itemId', CUSTOMER);
    expect(dnsManager.getOverview).toHaveBeenLastCalledWith('subscriptionId', 'itemId', ACTOR);
    await controller.claimSubdomain('subscriptionId', 'itemId', dto, CUSTOMER);
    expect(subdomains.claimSubdomain).toHaveBeenLastCalledWith('subscriptionId', 'itemId', dto, ACTOR);
    await controller.suggestSubdomain('subscriptionId', 'itemId', dto, CUSTOMER);
    expect(subdomains.suggestSubdomain).toHaveBeenLastCalledWith('subscriptionId', 'itemId', dto, ACTOR);
    await controller.addCustomerZone('subscriptionId', 'itemId', dto, CUSTOMER);
    expect(assignments.addCustomerZone).toHaveBeenLastCalledWith('subscriptionId', 'itemId', dto, ACTOR);
    await controller.removeGrant('subscriptionId', 'itemId', 'grantId', CUSTOMER);
    expect(grants.removeGrant).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', ACTOR);
    await controller.listRecords('subscriptionId', 'itemId', 'grantId', CUSTOMER);
    expect(dnsManager.listRecords).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', ACTOR);
    await controller.createRecord('subscriptionId', 'itemId', 'grantId', dto, CUSTOMER);
    expect(dnsManager.createRecord).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', dto, ACTOR);
    await controller.updateRecord('subscriptionId', 'itemId', 'grantId', 'recordId', dto, CUSTOMER);
    expect(dnsManager.updateRecord).toHaveBeenLastCalledWith(
      'subscriptionId',
      'itemId',
      'grantId',
      'recordId',
      dto,
      ACTOR,
    );
    await controller.deleteRecord('subscriptionId', 'itemId', 'grantId', 'recordId', CUSTOMER);
    expect(dnsManager.deleteRecord).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', 'recordId', ACTOR);
  });

  it('refuses requests without a user', async () => {
    await expect(controller.overview('subscriptionId', 'itemId', {} as never)).rejects.toThrow();
    expect(dnsManager.getOverview).not.toHaveBeenCalled();
  });
});
