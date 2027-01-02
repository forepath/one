import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminNetworkInterfacesController } from './admin-network-interfaces.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const OPTIONS = { asAdmin: true, actorUserId: 'person' };
const DTO = {};

describe('AdminNetworkInterfacesController', () => {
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
  const controller = new AdminNetworkInterfacesController(entries as never, links as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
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

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.addAddress(
        'subscriptionId',
        'itemId',
        DTO as never,
        { user: { id: 'person', roles: [UserRole.USER] } } as never,
      ),
    ).rejects.toThrow();
    await expect(controller.addAddress('subscriptionId', 'itemId', DTO as never)).rejects.toThrow();
    expect(entries.addAddress).not.toHaveBeenCalled();
  });

  it('has the permission of administrators on every route', () => {
    for (const name of Object.getOwnPropertyNames(AdminNetworkInterfacesController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (AdminNetworkInterfacesController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual(['network:admin']);
    }
  });
});
