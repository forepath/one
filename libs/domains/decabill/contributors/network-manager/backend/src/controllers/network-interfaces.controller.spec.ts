import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

import { NetworkInterfacesController } from './network-interfaces.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const OPTIONS = { userId: 'person', actorUserId: 'person' };
const DTO = {};

describe('NetworkInterfacesController', () => {
  const entries = {
    addAddress: jest.fn(),
    addMasquerade: jest.fn(),
    addRoute: jest.fn(),
    removeAddress: jest.fn(),
    removeMasquerade: jest.fn(),
    removeRoute: jest.fn(),
    setForwarding: jest.fn(),
    setLinkState: jest.fn(),
  };
  const links = {
    createBond: jest.fn(),
    createVlan: jest.fn(),
    deleteBond: jest.fn(),
    deleteVlan: jest.fn(),
    updateBond: jest.fn(),
    updateVlan: jest.fn(),
  };
  const controller = new NetworkInterfacesController(entries as never, links as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
    await controller.addAddress('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.removeAddress('subscriptionId', 'itemId', 'entryId', REQUEST);
    await controller.addRoute('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.removeRoute('subscriptionId', 'itemId', 'entryId', REQUEST);
    await controller.setForwarding('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.addMasquerade('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.removeMasquerade('subscriptionId', 'itemId', 'entryId', REQUEST);
    await controller.createBond('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.updateBond('subscriptionId', 'itemId', 'entryId', DTO as never, REQUEST);
    await controller.deleteBond('subscriptionId', 'itemId', 'entryId', REQUEST);
    await controller.createVlan('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.updateVlan('subscriptionId', 'itemId', 'entryId', DTO as never, REQUEST);
    await controller.deleteVlan('subscriptionId', 'itemId', 'entryId', REQUEST);
    await controller.setLinkState('subscriptionId', 'itemId', 'interfaceName', DTO as never, REQUEST);

    expect(entries.addAddress).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(entries.removeAddress).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', OPTIONS);
    expect(entries.addRoute).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(entries.removeRoute).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', OPTIONS);
    expect(entries.setForwarding).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(entries.addMasquerade).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(entries.removeMasquerade).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', OPTIONS);
    expect(links.createBond).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(links.updateBond).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', DTO, OPTIONS);
    expect(links.deleteBond).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', OPTIONS);
    expect(links.createVlan).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, OPTIONS);
    expect(links.updateVlan).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', DTO, OPTIONS);
    expect(links.deleteVlan).toHaveBeenCalledWith('subscriptionId', 'itemId', 'entryId', OPTIONS);
    expect(entries.setLinkState).toHaveBeenCalledWith('subscriptionId', 'itemId', 'interfaceName', DTO, OPTIONS);
  });

  it('refuses requests without a user', async () => {
    await expect(controller.addAddress('subscriptionId', 'itemId', DTO as never)).rejects.toThrow();
    expect(entries.addAddress).not.toHaveBeenCalled();
  });

  it('has a permission on every route, and a limit on every change', () => {
    for (const name of Object.getOwnPropertyNames(NetworkInterfacesController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (NetworkInterfacesController.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });
});
