import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminNetworkIpsController } from './admin-network-ips.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const OPTIONS = { asAdmin: true, actorUserId: 'person' };
const DTO = { address: 'address' };

describe('AdminNetworkIpsController', () => {
  const ips = {
    block: jest.fn(),
    disable: jest.fn(),
    enable: jest.fn(),
    getState: jest.fn(),
    unblock: jest.fn(),
    updateSettings: jest.fn(),
  };
  const controller = new AdminNetworkIpsController(ips as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
    await controller.getIps('subscriptionId', 'itemId', REQUEST);
    await controller.enableIps('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.disableIps('subscriptionId', 'itemId', REQUEST);
    await controller.updateIps('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.blockAddress('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.unblockAddress('subscriptionId', 'itemId', DTO as never, REQUEST);

    expect(ips.getState).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(ips.enable).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(ips.disable).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(ips.updateSettings).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(ips.block).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO.address, OPTIONS);
    expect(ips.unblock).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO.address, OPTIONS);
  });

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.getIps('subscriptionId', 'itemId', { user: { id: 'person', roles: [UserRole.USER] } } as never),
    ).rejects.toThrow();
    await expect(controller.getIps('subscriptionId', 'itemId')).rejects.toThrow();
    expect(ips.getState).not.toHaveBeenCalled();
  });

  it('has the permission of administrators on every route', () => {
    for (const name of Object.getOwnPropertyNames(AdminNetworkIpsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (AdminNetworkIpsController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual(['network:admin']);
    }
  });
});
