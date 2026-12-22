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
  const service = new InterconnectAccessService(
    networks as never,
    subscriptions as never,
    items as never,
    addons as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    subscriptions.findById.mockResolvedValue({ id: SUB_ID, userId: USER_ID, status: 'active' });
    addons.findActiveBySubscriptionId.mockResolvedValue([interconnectRow()]);
    addons.findActiveModuleRowsForUser.mockResolvedValue([interconnectRow()]);
    items.findByIdAndSubscriptionId.mockResolvedValue(item());
  });

  it('finds networks by owner only (other customers get 404), admins any network of the tenant', async () => {
    networks.findByIdAndUserId.mockResolvedValue(null);
    await expect(service.network(NETWORK_ID, { userId: OTHER_USER_ID })).rejects.toBeInstanceOf(NotFoundException);
    expect(networks.findByIdAndUserId).toHaveBeenCalledWith(NETWORK_ID, OTHER_USER_ID);
    await expect(service.network(NETWORK_ID, {})).rejects.toBeInstanceOf(NotFoundException);

    networks.findById.mockResolvedValue(network());
    await expect(service.network(NETWORK_ID, { asAdmin: true })).resolves.toMatchObject({ id: NETWORK_ID });
  });

  it('makes customers read-only when any Interconnect add-on says read, or none is active', async () => {
    await expect(service.assertWritable(USER_ID, { userId: USER_ID })).resolves.toBeUndefined();
    expect(await service.isReadOnly(USER_ID, { userId: USER_ID })).toBe(false);

    addons.findActiveModuleRowsForUser.mockResolvedValue([
      interconnectRow(),
      interconnectRow({ INTERCONNECT_CUSTOMER_ACCESS: 'read' }),
    ]);
    await expect(service.assertWritable(USER_ID, { userId: USER_ID })).rejects.toBeInstanceOf(ForbiddenException);
    expect(await service.isReadOnly(USER_ID, { userId: USER_ID })).toBe(true);
    // Admins are never read-only.
    await expect(service.assertWritable(USER_ID, { asAdmin: true })).resolves.toBeUndefined();

    addons.findActiveModuleRowsForUser.mockResolvedValue([]);
    await expect(service.assertWritable(USER_ID, { userId: USER_ID })).rejects.toThrow(
      'Interconnect is not enabled for any of your services',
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
