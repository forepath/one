import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';

import { DnsDomainsController } from './dns-domains.controller';

const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;

describe('DnsDomainsController', () => {
  const domains = {
    list: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
    verify: jest.fn(),
    listRecords: jest.fn(),
    createRecord: jest.fn(),
    updateRecord: jest.fn(),
    deleteRecord: jest.fn(),
    listAssignableServices: jest.fn(),
    assign: jest.fn(),
    unassign: jest.fn(),
  };
  const controller = new DnsDomainsController(domains as never);
  const dto = { name: 'example.org', dnsAccountId: 'account-1', access: 'read' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the signed-in customer', async () => {
    await controller.list(CUSTOMER);
    expect(domains.list).toHaveBeenLastCalledWith('customer-1');
    await controller.create(dto, CUSTOMER);
    expect(domains.create).toHaveBeenLastCalledWith('customer-1', 'example.org', 'account-1');
    await controller.get('id', CUSTOMER);
    expect(domains.get).toHaveBeenLastCalledWith('customer-1', 'id');
    await controller.remove('id', CUSTOMER);
    expect(domains.delete).toHaveBeenLastCalledWith('customer-1', 'id');
    await controller.verify('id', CUSTOMER);
    expect(domains.verify).toHaveBeenLastCalledWith('customer-1', 'id');
    await controller.listRecords('id', CUSTOMER);
    expect(domains.listRecords).toHaveBeenLastCalledWith('customer-1', 'id');
    await controller.createRecord('id', dto, CUSTOMER);
    expect(domains.createRecord).toHaveBeenLastCalledWith('customer-1', 'id', dto);
    await controller.updateRecord('id', 'recordId', dto, CUSTOMER);
    expect(domains.updateRecord).toHaveBeenLastCalledWith('customer-1', 'id', 'recordId', dto);
    await controller.deleteRecord('id', 'recordId', CUSTOMER);
    expect(domains.deleteRecord).toHaveBeenLastCalledWith('customer-1', 'id', 'recordId');
    await controller.listAssignableServices('id', CUSTOMER);
    expect(domains.listAssignableServices).toHaveBeenLastCalledWith('customer-1', 'id');
    await controller.assign('id', dto, CUSTOMER);
    expect(domains.assign).toHaveBeenLastCalledWith('customer-1', 'id', dto);
    await controller.unassign('id', 'grantId', CUSTOMER);
    expect(domains.unassign).toHaveBeenLastCalledWith('customer-1', 'id', 'grantId');
  });

  it('refuses requests without a user', async () => {
    await expect(controller.list({} as never)).rejects.toThrow();
    expect(domains.list).not.toHaveBeenCalled();
  });
});
