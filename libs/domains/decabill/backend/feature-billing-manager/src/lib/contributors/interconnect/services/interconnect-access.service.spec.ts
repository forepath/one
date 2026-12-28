import { ForbiddenException, NotFoundException } from '@nestjs/common';

import {
  ITEM_ID,
  NETWORK_ID,
  OTHER_USER_ID,
  SUB_ID,
  USER_ID,
  interconnectRow,
  item,
  member,
  mockOf,
  network,
} from './__fixtures__/interconnect-service.fixtures';
import { InterconnectAccessService } from './interconnect-access.service';

describe('InterconnectAccessService', () => {
  const networks = mockOf(['findById', 'findByIdAndUserId']);
  const subscriptions = mockOf(['findById']);
  const items = mockOf(['findByIdAndSubscriptionId']);
  const addons = mockOf(['findActiveModuleRowsForUser', 'findActiveBySubscriptionId']);
  const catalog = mockOf(['findByModuleKey']);
  const offering = mockOf(['assertAvailable']);
  const service = new InterconnectAccessService(
    networks as never,
    subscriptions as never,
    items as never,
    addons as never,
    catalog as never,
    offering as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    subscriptions.findById.mockResolvedValue({ id: SUB_ID, userId: USER_ID, status: 'active' });
    addons.findActiveBySubscriptionId.mockResolvedValue([interconnectRow()]);
    addons.findActiveModuleRowsForUser.mockResolvedValue([interconnectRow()]);
    items.findByIdAndSubscriptionId.mockResolvedValue(item());
    catalog.findByModuleKey.mockResolvedValue([{ isActive: true, configDefaultValues: {} }]);
  });

  it('finds networks by owner only (other customers get 404), admins any network of the tenant', async () => {
    networks.findByIdAndUserId.mockResolvedValue(null);
    await expect(service.network(NETWORK_ID, { userId: OTHER_USER_ID })).rejects.toBeInstanceOf(NotFoundException);
    expect(networks.findByIdAndUserId).toHaveBeenCalledWith(NETWORK_ID, OTHER_USER_ID);
    await expect(service.network(NETWORK_ID, {})).rejects.toBeInstanceOf(NotFoundException);

    networks.findById.mockResolvedValue(network());
    await expect(service.network(NETWORK_ID, { asAdmin: true })).resolves.toMatchObject({ id: NETWORK_ID });
  });

  it('makes customers read-only when any Interconnect add-on says read', async () => {
    await expect(service.assertWritable(USER_ID, { userId: USER_ID })).resolves.toBeUndefined();
    expect(await service.customerState(USER_ID, { userId: USER_ID })).toEqual({
      readOnly: false,
      serviceRequired: false,
    });

    addons.findActiveModuleRowsForUser.mockResolvedValue([
      interconnectRow(),
      interconnectRow({ INTERCONNECT_CUSTOMER_ACCESS: 'read' }),
    ]);
    await expect(service.assertWritable(USER_ID, { userId: USER_ID })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.assertCanPrepare(USER_ID, { userId: USER_ID })).rejects.toBeInstanceOf(ForbiddenException);
    expect(await service.customerState(USER_ID, { userId: USER_ID })).toEqual({
      readOnly: true,
      serviceRequired: false,
    });
    // Admins are never read-only.
    await expect(service.assertWritable(USER_ID, { asAdmin: true })).resolves.toBeUndefined();
    await expect(service.assertCanPrepare(USER_ID, { asAdmin: true })).resolves.toBeUndefined();
  });

  it('lets customers prepare own networks before a service has Interconnect, but nothing inside them', async () => {
    addons.findActiveModuleRowsForUser.mockResolvedValue([]);
    networks.findByIdAndUserId.mockResolvedValue(network());

    await expect(service.assertCanPrepare(USER_ID, { userId: USER_ID })).resolves.toBeUndefined();
    await expect(service.preparableNetwork(NETWORK_ID, { userId: USER_ID })).resolves.toMatchObject({ id: NETWORK_ID });
    await expect(service.writableNetwork(NETWORK_ID, { userId: USER_ID })).rejects.toThrow(
      'Interconnect is not enabled for any of your services',
    );
    expect(await service.customerState(USER_ID, { userId: USER_ID })).toEqual({
      readOnly: false,
      serviceRequired: true,
    });

    networks.findByIdAndUserId.mockResolvedValue(null);
    await expect(service.preparableNetwork(NETWORK_ID, { userId: OTHER_USER_ID })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses preparing without a service when no plan offers the add-on, except deleting', async () => {
    addons.findActiveModuleRowsForUser.mockResolvedValue([]);
    networks.findByIdAndUserId.mockResolvedValue(network());
    offering.assertAvailable.mockRejectedValue(new ForbiddenException('This add-on is not available'));

    await expect(service.assertCanPrepare(USER_ID, { userId: USER_ID })).rejects.toThrow('not available');
    await expect(service.preparableNetwork(NETWORK_ID, { userId: USER_ID })).rejects.toThrow('not available');
    await expect(service.preparableNetwork(NETWORK_ID, { userId: USER_ID }, 'delete')).resolves.toBeDefined();
    await expect(service.assertCanPrepare(USER_ID, { asAdmin: true })).resolves.toBeUndefined();

    // A service with the add-on is enough, whatever the plans offer today.
    addons.findActiveModuleRowsForUser.mockResolvedValue([interconnectRow()]);
    await expect(service.assertCanPrepare(USER_ID, { userId: USER_ID })).resolves.toBeUndefined();
    offering.assertAvailable.mockResolvedValue(undefined);
  });

  it.each([
    [
      'the catalog add-on is read-only',
      [{ isActive: true, configDefaultValues: { INTERCONNECT_CUSTOMER_ACCESS: 'read' } }],
    ],
    ['the catalog add-on is inactive', [{ isActive: false, configDefaultValues: {} }]],
    ['there is no catalog add-on', []],
  ])('refuses preparing networks without a service when %s', async (_, catalogAddons) => {
    addons.findActiveModuleRowsForUser.mockResolvedValue([]);
    catalog.findByModuleKey.mockResolvedValue(catalogAddons);

    await expect(service.assertCanPrepare(USER_ID, { userId: USER_ID })).rejects.toThrow(
      'Interconnect changes are not available',
    );
  });

  it('resolves only own, live services with Interconnect active; 403 while suspended', async () => {
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { userId: USER_ID })).resolves.toMatchObject({
      item: { id: ITEM_ID },
    });
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { userId: OTHER_USER_ID })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    subscriptions.findById.mockResolvedValueOnce({ id: SUB_ID, userId: USER_ID, status: 'canceled' });
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { userId: USER_ID })).rejects.toBeInstanceOf(NotFoundException);

    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { userId: USER_ID })).rejects.toThrow(
      'Interconnect is not enabled for this service',
    );

    items.findByIdAndSubscriptionId.mockResolvedValue(item({ suspendedAt: new Date() }));
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { userId: USER_ID })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, { asAdmin: true })).resolves.toBeDefined();
    await expect(service.serviceTarget(SUB_ID, ITEM_ID, {}, true)).resolves.toBeDefined();
  });

  it('refuses customer changes of members whose server is suspended', async () => {
    items.findByIdAndSubscriptionId.mockResolvedValue(item({ suspendedAt: new Date() }));

    await expect(service.assertMemberHostWritable(member('m1'), { userId: USER_ID })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.assertMemberHostWritable(member('m1'), { asAdmin: true })).resolves.toBeUndefined();
    await expect(
      service.assertMemberHostWritable(member('x', { kind: 'external', itemId: null }), { userId: USER_ID }),
    ).resolves.toBeUndefined();
  });
});
