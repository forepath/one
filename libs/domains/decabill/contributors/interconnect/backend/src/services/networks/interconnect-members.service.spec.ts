import { ForbiddenException } from '@nestjs/common';

import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, NETWORK_ID, ITEM_ID, ITEM_2 } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectMembersService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('removes a member (rows, policy refs, peerings of the gateway) and reconciles all servers', async () => {
    const { members, policy, peerings, reconciler, events, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
    members.findById.mockResolvedValue(member('m1', { role: 'gateway' }));
    members.listByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' })]);
    peerings.listByNetworkId.mockResolvedValue([
      { id: 'p1', networkAId: NETWORK_ID, networkBId: 'nb', gatewayAMemberId: 'm1' },
    ]);

    await services.members.removeMember(NETWORK_ID, 'm1', customer);

    expect(peerings.transitionStatus).toHaveBeenCalledWith('p1', ['pending', 'active'], 'revoked');
    expect(policy.deleteByRef).toHaveBeenCalledWith(NETWORK_ID, 'm1');
    expect(members.deleteById).toHaveBeenCalledWith('m1');
    expect(events.memberLeft).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ memberId: 'm1' }));
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
  });

  it('refuses customer changes of a suspended member', async () => {
    const { access, members, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('m1'));
    access.assertMemberHostWritable.mockRejectedValueOnce(new ForbiddenException('suspended'));

    await expect(services.members.updateMember(NETWORK_ID, 'm1', { role: 'hub' }, customer)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(members.save).not.toHaveBeenCalled();
  });

  it('leaves every network on deactivation and returns the other servers to reconcile', async () => {
    const { members, topology, reconciler, services } = world;

    members.listByItemId.mockResolvedValue([member('m1')]);
    reconciler.itemIdsOfNetworks.mockResolvedValue([ITEM_ID, ITEM_2]);

    expect(await services.members.leaveAllNetworks(ITEM_ID, 'deactivation')).toEqual([ITEM_2]);
    expect(members.deleteById).toHaveBeenCalledWith('m1');
    expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });
});
