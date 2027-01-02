import { NotFoundException, ForbiddenException } from '@nestjs/common';

import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import {
  USER_ID,
  item,
  member,
  ITEM_ID,
  NETWORK_ID,
  SUB_ID,
  summary,
  SUB_2,
  OTHER_USER_ID,
  ITEM_2,
  network,
} from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectServerMembersService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('lists services with Interconnect active in one query, with memberships (provider ref for admins only)', async () => {
    const { members, items, services } = world;

    items.findLiveProvisionedWithActiveModule.mockResolvedValue([
      {
        ...item({ hostname: 'web-1', displayName: null, suspendedAt: new Date() }),
        configSnapshot: { osImage: 'ubuntu-24.04' },
        subscription: { number: 'SUB-000244', plan: { name: 'Cloud S' } },
      },
    ]);
    members.listByItemIds.mockResolvedValue([member('m1', { itemId: ITEM_ID, networkId: NETWORK_ID })]);

    const [customerView] = await services.serverMembers.listJoinableServices(USER_ID, customer);

    expect(items.findLiveProvisionedWithActiveModule).toHaveBeenCalledWith(USER_ID, 'interconnect');
    expect(customerView).toEqual({
      subscriptionId: SUB_ID,
      itemId: ITEM_ID,
      subscriptionNumber: 'SUB-000244',
      hostname: 'web-1',
      name: 'Cloud S',
      planName: 'Cloud S',
      osImage: 'ubuntu-24.04',
      suspended: true,
      memberships: [NETWORK_ID],
    });

    const [adminView] = await services.serverMembers.listJoinableServices(USER_ID, { asAdmin: true });

    expect(adminView.providerReference).toBeTruthy();
  });

  it('answers an empty list without a membership lookup', async () => {
    const { members, services } = world;

    expect(await services.serverMembers.listJoinableServices(USER_ID, customer)).toEqual([]);
    expect(members.listByItemIds).not.toHaveBeenCalled();
  });

  it('adds an own server with Interconnect active (waiting, host key from the summary) and links it', async () => {
    const { members, topology, reconciler, services } = world;
    const result = await services.serverMembers.addServerMember(
      NETWORK_ID,
      { subscriptionId: SUB_ID, itemId: ITEM_ID },
      customer,
    );

    expect(result).toMatchObject({ kind: 'server', status: 'waiting', ipv4Address: '10.200.0.1', name: 'web-1' });
    expect(members.build).toHaveBeenCalledWith(expect.objectContaining({ publicKey: summary().publicKey }));
    expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });

  it('never adds services of other customers (tenant isolation), inactive add-ons or duplicates', async () => {
    const { members, subscriptions, addons, services } = world;

    subscriptions.findById.mockResolvedValueOnce({ id: SUB_2, userId: OTHER_USER_ID, status: 'active' });
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_2, itemId: ITEM_2 }, customer),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Admins too: only the network owner's services (cross-customer meshes go through peering).
    subscriptions.findById.mockResolvedValueOnce({ id: SUB_2, userId: OTHER_USER_ID, status: 'active' });
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_2, itemId: ITEM_2 }, { asAdmin: true }),
    ).rejects.toBeInstanceOf(NotFoundException);

    addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toThrow('Interconnect is not enabled for this service');

    members.findByNetworkIdAndItemId.mockResolvedValueOnce(member('m1'));
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toThrow('The service is a member of this network already');
  });

  it('refuses suspended servers for customers, the member limit and a second dynamic network', async () => {
    const { access, networks, members, items, services } = world;

    items.findByIdAndSubscriptionId.mockResolvedValueOnce(item({ suspendedAt: new Date() }));
    access.assertMemberHostWritable.mockRejectedValueOnce(new ForbiddenException('suspended'));
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toBeInstanceOf(ForbiddenException);

    members.listByNetworkId.mockResolvedValueOnce(Array.from({ length: 50 }, (_, index) => member(`m${index}`)));
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toThrow('At most 50 members per network');

    access.writableNetwork.mockResolvedValueOnce(network({ mode: 'dynamic' }));
    members.listByItemId.mockResolvedValueOnce([member('other', { networkId: 'other-network' })]);
    networks.listByIds.mockResolvedValueOnce([network({ id: 'other-network', mode: 'dynamic' })]);
    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toMatchObject({
      response: {
        message: 'A server can be in only one network with dynamic routing',
        code: 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT',
      },
      status: 409,
    });
  });
});
