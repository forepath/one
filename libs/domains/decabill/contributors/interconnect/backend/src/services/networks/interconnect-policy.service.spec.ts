import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, NETWORK_ID } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectPolicyService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('replaces the ordered policy (members / subnets of the network only)', async () => {
    const { networks, members, policy, services } = world;

    members.listByNetworkId.mockResolvedValue([member('aaaaaaaa-1111-4111-8111-111111111111')]);

    await expect(
      services.policy.replacePolicy(
        NETWORK_ID,
        { rules: [{ action: 'allow', sourceKind: 'member', sourceRef: 'bbbbbbbb-1111-4111-8111-111111111111' }] },
        customer,
      ),
    ).rejects.toThrow('Source member is not part of the network');

    await services.policy.replacePolicy(
      NETWORK_ID,
      {
        defaultPolicy: 'deny',
        rules: [
          {
            action: 'allow',
            protocol: 'tcp',
            port: '443',
            sourceKind: 'member',
            sourceRef: 'aaaaaaaa-1111-4111-8111-111111111111',
          },
        ],
      },
      customer,
    );

    expect(policy.replaceForNetwork).toHaveBeenCalledWith(NETWORK_ID, [
      expect.objectContaining({ action: 'allow', protocol: 'tcp', portFrom: 443, portTo: 443, sourceKind: 'member' }),
    ]);
    expect(networks.save).toHaveBeenCalledWith(expect.objectContaining({ defaultPolicy: 'deny' }));
  });
});
