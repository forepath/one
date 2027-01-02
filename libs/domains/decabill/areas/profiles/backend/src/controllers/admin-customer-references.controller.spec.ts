import 'reflect-metadata';

import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { NotFoundException } from '@nestjs/common';

import { AdminCustomerReferencesController } from './admin-customer-references.controller';

describe('AdminCustomerReferencesController', () => {
  const references = {
    assertCustomerInTenant: jest.fn(),
    getOwnerId: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const controller = new AdminCustomerReferencesController(references as never);
  const req = { user: { id: 'admin', roles: ['admin'] } } as never;
  const actor = { userId: 'admin', isAdmin: true };

  beforeEach(() => {
    jest.resetAllMocks();
    references.getOwnerId.mockResolvedValue('u1');
  });

  it('is for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminCustomerReferencesController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);
  });

  it('lists and registers only for a customer of the tenant', async () => {
    const dto = { userId: 'u1', kind: 'order', value: 'PO-1' } as never;

    await controller.list('u1', 'order', undefined, 10);
    await controller.create(req, dto);

    expect(references.list).toHaveBeenCalledWith('u1', { kind: 'order', search: undefined, limit: 10 });
    expect(references.create).toHaveBeenCalledWith('u1', dto, actor);

    references.assertCustomerInTenant.mockRejectedValue(new NotFoundException());

    await expect(controller.list('u2')).rejects.toThrow(NotFoundException);
    await expect(controller.create(req, dto)).rejects.toThrow(NotFoundException);
    expect(references.list).toHaveBeenCalledTimes(1);
    expect(references.create).toHaveBeenCalledTimes(1);
  });

  it('acts for the owner of a reference', async () => {
    await controller.get('r1');
    await controller.update(req, 'r1', { label: 'x' });
    await controller.delete(req, 'r1');

    expect(references.get).toHaveBeenCalledWith('u1', 'r1');
    expect(references.update).toHaveBeenCalledWith('u1', 'r1', { label: 'x' }, actor);
    expect(references.delete).toHaveBeenCalledWith('u1', 'r1', actor);
  });
});
