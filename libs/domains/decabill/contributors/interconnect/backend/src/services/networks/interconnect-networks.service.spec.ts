import { ConflictException, BadRequestException, ForbiddenException } from '@nestjs/common';

import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, OTHER_USER_ID, NETWORK_ID, member, network, ITEM_ID } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectNetworksService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('creates a network with an allocated IPv4 overlay and an IPv6 ULA /64, audited and published', async () => {
    const { access, networks, events, audit, services } = world;

    networks.listCidrs.mockResolvedValue([
      { id: 'x', userId: OTHER_USER_ID, ipv4Cidr: '10.200.0.0/24', ipv6Cidr: null },
    ]);

    const result = await services.networks.createNetwork({ name: 'office' }, customer);

    expect(access.assertCanPrepare).toHaveBeenCalledWith(USER_ID, customer);
    expect(networks.build).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        ipv4Cidr: '10.200.1.0/24',
        ipv6Cidr: expect.stringMatching(/^fd12:3456:789a:1::\/64$/),
      }),
    );
    expect(result.id).toBe(NETWORK_ID);
    expect(events.networkCreated).toHaveBeenCalledWith(USER_ID, { networkId: NETWORK_ID, name: 'office' });
    expect(audit.record).toHaveBeenCalledWith(
      USER_ID,
      customer,
      expect.objectContaining({ resourceType: 'network', action: 'create' }),
    );
  });

  it('reports structured warnings on the detail (external devices without a hub)', async () => {
    const { members, services } = world;

    members.listByNetworkId.mockResolvedValueOnce([
      member('a'),
      member('x', { kind: 'external', itemId: null, subscriptionId: null }),
    ]);

    const detail = await services.networks.getNetwork(NETWORK_ID, customer);

    expect(detail.warnings).toEqual([
      {
        code: 'INTERCONNECT_EXTERNAL_WITHOUT_HUB',
        message: 'External members need a hub or gateway server to connect to',
      },
    ]);
  });

  it('enforces the per-customer limit, unique names and non-overlapping custom ranges', async () => {
    const { networks, services } = world;

    networks.countByUserId.mockResolvedValueOnce(10);
    await expect(services.networks.createNetwork({ name: 'a' }, customer)).rejects.toBeInstanceOf(ConflictException);

    networks.findByUserIdAndName.mockResolvedValueOnce(network());
    await expect(services.networks.createNetwork({ name: 'office' }, customer)).rejects.toThrow(
      'A network with this name exists already',
    );

    networks.listCidrs.mockResolvedValueOnce([
      { id: 'x', userId: OTHER_USER_ID, ipv4Cidr: '10.50.0.0/16', ipv6Cidr: null },
    ]);
    await expect(services.networks.createNetwork({ name: 'b', ipv4Cidr: '10.50.3.0/24' }, customer)).rejects.toThrow(
      'The range overlaps another network',
    );
    await expect(
      services.networks.createNetwork({ name: 'c', ipv4Cidr: '127.0.0.0/24' }, customer),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses changes for read-only customers (access check first)', async () => {
    const { access, networks, services } = world;

    access.assertCanPrepare.mockRejectedValueOnce(new ForbiddenException('Interconnect changes are not available'));
    await expect(services.networks.createNetwork({ name: 'office' }, customer)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    access.preparableNetwork.mockRejectedValueOnce(new ForbiddenException('Interconnect changes are not available'));
    await expect(services.networks.deleteNetwork(NETWORK_ID, customer)).rejects.toBeInstanceOf(ForbiddenException);
    expect(networks.deleteById).not.toHaveBeenCalled();
  });

  it('deletes a network: peerings revoked, servers reconciled', async () => {
    const { networks, links, peerings, reconciler, events, services } = world;

    peerings.listByNetworkId.mockResolvedValue([{ id: 'peering-1', status: 'active' }]);

    await services.networks.deleteNetwork(NETWORK_ID, customer);

    expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending', 'active'], 'revoked');
    expect(links.deleteByPeeringId).toHaveBeenCalledWith('peering-1');
    expect(networks.deleteById).toHaveBeenCalledWith(NETWORK_ID);
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
    expect(events.networkDeleted).toHaveBeenCalled();
  });

  it('re-links and reconciles after a transport change', async () => {
    const { networks, topology, reconciler, services } = world;

    await services.networks.updateNetwork(NETWORK_ID, { defaultTransport: 'vxlan' }, customer);

    expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
    expect(networks.save).toHaveBeenCalledWith(expect.objectContaining({ defaultTransport: 'vxlan' }));
  });
});
