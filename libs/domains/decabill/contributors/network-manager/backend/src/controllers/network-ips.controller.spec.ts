import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

import { NetworkIpsController } from './network-ips.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const OPTIONS = { userId: 'person', actorUserId: 'person' };
const DTO = { address: 'address' };

describe('NetworkIpsController', () => {
  const ips = {
    block: jest.fn(),
    disable: jest.fn(),
    enable: jest.fn(),
    getState: jest.fn(),
    unblock: jest.fn(),
    updateSettings: jest.fn(),
  };
  const controller = new NetworkIpsController(ips as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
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

  it('refuses requests without a user', async () => {
    await expect(controller.getIps('subscriptionId', 'itemId')).rejects.toThrow();
    expect(ips.getState).not.toHaveBeenCalled();
  });

  it('has a permission on every route, and a limit on every change', () => {
    for (const name of Object.getOwnPropertyNames(NetworkIpsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (NetworkIpsController.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });
});
