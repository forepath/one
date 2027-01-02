import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

import { NetworkManagerController } from './network-manager.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const OPTIONS = { userId: 'person', actorUserId: 'person' };
const DTO = {};

describe('NetworkManagerController', () => {
  const overview = { getOverview: jest.fn() };
  const setup = { installTooling: jest.fn() };
  const firewall = {
    createRule: jest.fn(),
    deleteRule: jest.fn(),
    disableFirewall: jest.fn(),
    enableFirewall: jest.fn(),
  };
  const controller = new NetworkManagerController(overview as never, setup as never, firewall as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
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

  it('refuses requests without a user', async () => {
    await expect(controller.getOverview('subscriptionId', 'itemId')).rejects.toThrow();
    expect(overview.getOverview).not.toHaveBeenCalled();
  });

  it('has a permission on every route, and a limit on every change', () => {
    for (const name of Object.getOwnPropertyNames(NetworkManagerController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (NetworkManagerController.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });
});
