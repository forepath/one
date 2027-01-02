import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminNetworkPresetsController } from './admin-network-presets.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const OPTIONS = { asAdmin: true, actorUserId: 'person' };
const DTO = { services: 'services' };
const QUERY = { kind: 'kind', userId: 'userId' };

describe('AdminNetworkPresetsController', () => {
  const presets = {
    assign: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    list: jest.fn(),
    listServices: jest.fn(),
    remove: jest.fn(),
    resumeRollout: jest.fn(),
    update: jest.fn(),
  };
  const controller = new AdminNetworkPresetsController(presets as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
    await controller.listServices(QUERY as never, REQUEST);
    await controller.list(QUERY as never, REQUEST);
    await controller.create(DTO as never, REQUEST);
    await controller.get('id', REQUEST);
    await controller.update('id', DTO as never, REQUEST);
    await controller.remove('id', REQUEST);
    await controller.assign('id', DTO as never, REQUEST);
    await controller.resumeRollout('id', REQUEST);

    expect(presets.listServices).toHaveBeenCalledWith(OPTIONS, QUERY.userId);
    expect(presets.list).toHaveBeenCalledWith(QUERY.kind, OPTIONS);
    expect(presets.create).toHaveBeenCalledWith(DTO, OPTIONS);
    expect(presets.get).toHaveBeenCalledWith('id', OPTIONS);
    expect(presets.update).toHaveBeenCalledWith('id', DTO, OPTIONS);
    expect(presets.remove).toHaveBeenCalledWith('id', OPTIONS);
    expect(presets.assign).toHaveBeenCalledWith('id', DTO.services, OPTIONS);
    expect(presets.resumeRollout).toHaveBeenCalledWith('id', OPTIONS);
  });

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.listServices(QUERY as never, { user: { id: 'person', roles: [UserRole.USER] } } as never),
    ).rejects.toThrow();
    await expect(controller.listServices(QUERY as never)).rejects.toThrow();
    expect(presets.listServices).not.toHaveBeenCalled();
  });

  it('has the permission of administrators on every route', () => {
    for (const name of Object.getOwnPropertyNames(AdminNetworkPresetsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (AdminNetworkPresetsController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual(['network:admin']);
    }
  });
});
