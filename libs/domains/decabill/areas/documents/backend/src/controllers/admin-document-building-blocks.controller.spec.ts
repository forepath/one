import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { AdminDocumentBuildingBlocksController } from './admin-document-building-blocks.controller';

describe('AdminDocumentBuildingBlocksController', () => {
  const service = {
    list: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    publish: jest.fn(),
    archive: jest.fn(),
    unarchive: jest.fn(),
    listVersions: jest.fn(),
    getVersion: jest.fn(),
  };
  const controller = new AdminDocumentBuildingBlocksController(service as never);
  const requestOf = (role: UserRole) => ({ user: { id: 'user-1', roles: [role] } }) as never;

  it('hands everything to the service', async () => {
    const dto = { name: 'Terms' } as never;

    await controller.list(10, 20, 'terms', true);
    await controller.create(dto, requestOf(UserRole.MANAGER));
    await controller.get('b1');
    await controller.update('b1', dto);
    await controller.archive('b1');
    await controller.unarchive('b1');
    await controller.versions('b1');
    await controller.version('b1', 'v1');

    expect(Object.values(service).flatMap(({ mock }) => mock.calls)).toEqual([
      [{ limit: 10, offset: 20, search: 'terms', includeArchived: true }],
      [dto, 'user-1'],
      ['b1'],
      ['b1', dto],
      ['b1'],
      ['b1'],
      ['b1'],
      ['b1', 'v1'],
    ]);
  });

  it('lets only administrators publish', async () => {
    await expect(controller.publish('b1', requestOf(UserRole.MANAGER))).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.publish).not.toHaveBeenCalled();
    await controller.publish('b1', requestOf(UserRole.ADMIN));
    expect(service.publish).toHaveBeenCalledWith('b1', 'user-1');
  });
});
