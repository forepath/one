import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { AdminDnsDomainsController } from './admin-dns-domains.controller';

const ADMIN = { user: { id: 'admin-1', roles: [UserRole.ADMIN] } } as unknown as RequestWithUser;
const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;

describe('AdminDnsDomainsController', () => {
  const domains = {
    get: jest.fn(),
    listRecords: jest.fn(),
    createRecord: jest.fn(),
    updateRecord: jest.fn(),
    deleteRecord: jest.fn(),
    listAssignableServices: jest.fn(),
    assign: jest.fn(),
    unassign: jest.fn(),
  };
  const controller = new AdminDnsDomainsController(domains as never);
  const dto = { name: 'example.org', dnsAccountId: 'account-1', access: 'read' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator', async () => {
    await controller.get('id', ADMIN);
    expect(domains.get).toHaveBeenLastCalledWith('id');
    await controller.listRecords('id', ADMIN);
    expect(domains.listRecords).toHaveBeenLastCalledWith('id');
    await controller.createRecord('id', dto, ADMIN);
    expect(domains.createRecord).toHaveBeenLastCalledWith('id', dto);
    await controller.updateRecord('id', 'recordId', dto, ADMIN);
    expect(domains.updateRecord).toHaveBeenLastCalledWith('id', 'recordId', dto);
    await controller.deleteRecord('id', 'recordId', ADMIN);
    expect(domains.deleteRecord).toHaveBeenLastCalledWith('id', 'recordId');
    await controller.listAssignableServices('id', ADMIN);
    expect(domains.listAssignableServices).toHaveBeenLastCalledWith('id');
    await controller.assign('id', dto, ADMIN);
    expect(domains.assign).toHaveBeenLastCalledWith('id', dto);
    await controller.unassign('id', 'grantId', ADMIN);
    expect(domains.unassign).toHaveBeenLastCalledWith('id', 'grantId');
  });

  it('refuses customers', async () => {
    await expect(controller.get('id', CUSTOMER)).rejects.toThrow(ForbiddenException);
    expect(domains.get).not.toHaveBeenCalled();
  });
});
