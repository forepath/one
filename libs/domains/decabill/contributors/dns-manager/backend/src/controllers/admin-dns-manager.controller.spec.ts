import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { AdminDnsManagerController } from './admin-dns-manager.controller';

const ADMIN = { user: { id: 'admin-1', roles: [UserRole.ADMIN] } } as unknown as RequestWithUser;
const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const ACTOR = { asAdmin: true };

describe('AdminDnsManagerController', () => {
  const dnsManager = {
    getOverview: jest.fn(),
    listRecords: jest.fn(),
    createRecord: jest.fn(),
    updateRecord: jest.fn(),
    deleteRecord: jest.fn(),
  };
  const assignments = { addCustomerZone: jest.fn() };
  const grants = { createGrantAsAdmin: jest.fn(), updateGrantAccess: jest.fn(), removeGrant: jest.fn() };
  const controller = new AdminDnsManagerController(dnsManager as never, assignments as never, grants as never);
  const dto = { name: 'example.org', dnsAccountId: 'account-1', access: 'read' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator', async () => {
    await controller.overview('subscriptionId', 'itemId', ADMIN);
    expect(dnsManager.getOverview).toHaveBeenLastCalledWith('subscriptionId', 'itemId', ACTOR);
    await controller.createGrant('subscriptionId', 'itemId', dto, ADMIN);
    expect(grants.createGrantAsAdmin).toHaveBeenLastCalledWith('subscriptionId', 'itemId', dto);
    await controller.addCustomerZone('subscriptionId', 'itemId', dto, ADMIN);
    expect(assignments.addCustomerZone).toHaveBeenLastCalledWith('subscriptionId', 'itemId', dto, ACTOR);
    await controller.updateGrant('subscriptionId', 'itemId', 'grantId', dto, ADMIN);
    expect(grants.updateGrantAccess).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', 'read');
    await controller.removeGrant('subscriptionId', 'itemId', 'grantId', ADMIN);
    expect(grants.removeGrant).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', ACTOR);
    await controller.listRecords('subscriptionId', 'itemId', 'grantId', ADMIN);
    expect(dnsManager.listRecords).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', ACTOR);
    await controller.createRecord('subscriptionId', 'itemId', 'grantId', dto, ADMIN);
    expect(dnsManager.createRecord).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', dto, ACTOR);
    await controller.updateRecord('subscriptionId', 'itemId', 'grantId', 'recordId', dto, ADMIN);
    expect(dnsManager.updateRecord).toHaveBeenLastCalledWith(
      'subscriptionId',
      'itemId',
      'grantId',
      'recordId',
      dto,
      ACTOR,
    );
    await controller.deleteRecord('subscriptionId', 'itemId', 'grantId', 'recordId', ADMIN);
    expect(dnsManager.deleteRecord).toHaveBeenLastCalledWith('subscriptionId', 'itemId', 'grantId', 'recordId', ACTOR);
  });

  it('refuses customers', async () => {
    await expect(controller.overview('subscriptionId', 'itemId', CUSTOMER)).rejects.toThrow(ForbiddenException);
    expect(dnsManager.getOverview).not.toHaveBeenCalled();
  });
});
