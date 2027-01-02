import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, NETWORK_ID, SUB_ID, ITEM_ID, member } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectMemberRulesService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('limits links per member (full mesh grows quadratically)', async () => {
    const { topology, services } = world;

    topology.desiredPairs.mockReturnValueOnce(
      Array.from({ length: 65 }, (_, index) => ({ memberAId: 'new', memberBId: `p${index}` })),
    );

    await expect(
      services.serverMembers.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
    ).rejects.toThrow('At most 64 links per member');
  });

  it('refuses removing the last hub while external devices depend on it', async () => {
    const { members, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('hub', { role: 'hub' }));
    members.listByNetworkId.mockResolvedValue([
      member('hub', { role: 'hub' }),
      member('x', { kind: 'external', itemId: null }),
    ]);

    await expect(services.members.removeMember(NETWORK_ID, 'hub', customer)).rejects.toThrow(
      'Remove the external members first',
    );
  });
});
