import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, NETWORK_ID, summary, link } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectSubnetsService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('announces subnets from gateways only, detected ones must be on the host', async () => {
    const { members, reconciler, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('m1'));
    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.168.10.0/24' }, customer),
    ).rejects.toThrow('Only gateway servers and external devices announce subnets');

    members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '10.200.0.0/25' }, customer),
    ).rejects.toThrow('overlaps the network range');
    await expect(
      services.subnets.createSubnet(
        NETWORK_ID,
        { memberId: 'm1', cidr: '192.168.10.0/24', source: 'detected' },
        customer,
      ),
    ).rejects.toThrow('The subnet was not detected on this server');

    const created = await services.subnets.createSubnet(
      NETWORK_ID,
      { memberId: 'm1', cidr: '192.168.10.0/24' },
      customer,
    );

    expect(created).toMatchObject({ cidr: '192.168.10.0/24', metric: 100, source: 'manual' });
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });

  it('refuses subnets overlapping the gateway underlay (self-lockout guard), public ones stay allowed', async () => {
    const { members, summaries, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
    summaries.findByItemId.mockResolvedValue(summary({ primaryNetworks: ['198.51.100.0/24'] }));

    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '203.0.113.0/24' }, customer),
    ).rejects.toThrow('overlaps the underlay of the gateway (203.0.113.10/32)');
    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '198.51.100.128/25' }, customer),
    ).rejects.toThrow('overlaps the underlay of the gateway (198.51.100.0/24)');
    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.0.2.0/24' }, customer),
    ).resolves.toMatchObject({ cidr: '192.0.2.0/24' });
  });

  it('lets external devices announce subnets that overlap no server network', async () => {
    const { members, links, summaries, reconciler, services } = world;
    const device = member('x', { kind: 'external', itemId: null, subscriptionId: null });

    members.findByIdAndNetworkId.mockResolvedValue(device);
    members.listByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' }), device]);
    links.listByMemberIds.mockResolvedValue([link('l1', 'm1', 'x', { endpointA: '203.0.113.10', endpointB: null })]);
    summaries.findByItemId.mockResolvedValue(
      summary({
        privateNetworks: [
          { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.2', family: 'ipv4', providerMatch: true },
        ],
      }),
    );

    for (const cidr of ['10.0.5.0/24', '203.0.113.0/24']) {
      await expect(services.subnets.createSubnet(NETWORK_ID, { memberId: 'x', cidr }, customer)).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ code: 'INTERCONNECT_ADDRESS_CONFLICT' }),
      });
    }

    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'x', cidr: '10.201.0.0/24', source: 'detected' }, customer),
    ).rejects.toThrow('The subnet was not detected on this server');
    await expect(
      services.subnets.createSubnet(NETWORK_ID, { memberId: 'x', cidr: '10.201.0.0/24' }, customer),
    ).resolves.toMatchObject({ cidr: '10.201.0.0/24', memberId: 'x' });
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });

  it('shows the subnet problems of the servers in the network, only for its own subnets', async () => {
    const { members, subnets, summaries, services } = world;
    const warning = (subnetId: string) => ({
      code: 'INTERCONNECT_SUBNET_UNREACHABLE',
      params: { subnetId, cidr: '10.201.0.0/24' },
      message: 'x',
    });

    members.listByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' })]);
    subnets.listByNetworkId.mockResolvedValue([
      { id: 'sub-1', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.201.0.0/24' },
    ]);
    summaries.findByItemId.mockResolvedValue(summary({ hostWarnings: [warning('sub-1'), warning('gone')] as never }));

    const detail = await services.networks.getNetwork(NETWORK_ID, customer);

    expect(detail.warnings).toEqual([warning('sub-1')]);
  });
});
