import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, NETWORK_ID } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectUsesService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('keeps networks and members another add-on uses', async () => {
    const { networks, members, uses, services } = world;

    uses.listByNetworkIds.mockResolvedValue([
      {
        moduleKey: 'container-manager',
        label: 'Swarm shop',
        memberIds: ['m1'],
        ports: [
          { protocol: 'tcp', portFrom: 2377, portTo: 2377 },
          { protocol: 'udp', portFrom: 5000, portTo: 5010 },
        ],
      },
    ]);
    members.findByIdAndNetworkId.mockResolvedValue(member('m1'));

    for (const attempt of [
      services.networks.deleteNetwork(NETWORK_ID, customer),
      services.members.removeMember(NETWORK_ID, 'm1', customer),
    ]) {
      await expect(attempt).rejects.toMatchObject({
        response: { code: 'INTERCONNECT_IN_USE', usedBy: 'Swarm shop' },
      });
    }

    expect(networks.deleteById).not.toHaveBeenCalled();
    expect(members.deleteById).not.toHaveBeenCalled();
    expect((await services.policy.getPolicy(NETWORK_ID, customer)).uses).toEqual([
      {
        module: 'container-manager',
        label: 'Swarm shop',
        memberIds: ['m1'],
        ports: ['2377/tcp', '5000-5010/udp'],
      },
    ]);
  });
});
