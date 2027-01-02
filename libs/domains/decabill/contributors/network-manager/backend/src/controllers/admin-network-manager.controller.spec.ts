import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminNetworkManagerController } from './admin-network-manager.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const OPTIONS = { asAdmin: true, actorUserId: 'person' };
const DTO = {};

describe('AdminNetworkManagerController', () => {
  const overview = { getOverview: jest.fn() };
  const setup = { installTooling: jest.fn() };
  const firewall = {
    createRule: jest.fn(),
    deleteRule: jest.fn(),
    disableFirewall: jest.fn(),
    enableFirewall: jest.fn(),
  };
  const controller = new AdminNetworkManagerController(overview as never, setup as never, firewall as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
    await controller.getOverview('subscriptionId', 'itemId', REQUEST);
    await controller.installTooling('subscriptionId', 'itemId', REQUEST);
    await controller.enableFirewall('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.disableFirewall('subscriptionId', 'itemId', REQUEST);
    await controller.createRule('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.deleteRule('subscriptionId', 'itemId', 'ruleId', REQUEST);

    expect(overview.getOverview).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(setup.installTooling).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(firewall.enableFirewall).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(firewall.disableFirewall).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(firewall.createRule).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(firewall.deleteRule).toHaveBeenCalledWith('subscriptionId', 'itemId', 'ruleId', OPTIONS);
  });

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.getOverview('subscriptionId', 'itemId', { user: { id: 'person', roles: [UserRole.USER] } } as never),
    ).rejects.toThrow();
    await expect(controller.getOverview('subscriptionId', 'itemId')).rejects.toThrow();
    expect(overview.getOverview).not.toHaveBeenCalled();
  });

  it('has the permission of administrators on every route', () => {
    for (const name of Object.getOwnPropertyNames(AdminNetworkManagerController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (AdminNetworkManagerController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual(['network:admin']);
    }
  });
});
