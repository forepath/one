import type { InterconnectApi } from '@decabill/interconnect-api';

import { ContainerSwarmNetworksService } from './container-swarm-networks.service';

describe('ContainerSwarmNetworksService', () => {
  const interconnect = {
    listNetworks: jest.fn().mockResolvedValue([{ id: 'n1' }]),
    listNetworksByIds: jest.fn().mockResolvedValue([{ id: 'n1' }]),
    serverMembers: jest.fn().mockResolvedValue([{ memberId: 'm1' }]),
    canAddMembers: jest.fn().mockResolvedValue(true),
    ensureMember: jest.fn().mockResolvedValue(undefined),
    effectiveMtu: jest.fn().mockResolvedValue(1420),
    reservedCidrs: jest.fn().mockResolvedValue(['10.0.0.0/8']),
    setUse: jest.fn().mockResolvedValue(undefined),
    membersWithPolicy: jest.fn().mockResolvedValue(new Set(['m1'])),
    removeUse: jest.fn().mockResolvedValue(undefined),
  } satisfies InterconnectApi;

  it('asks Interconnect', async () => {
    const networks = new ContainerSwarmNetworksService(interconnect);
    const members = [{ memberId: 'm1', itemId: 'i1' }];
    const server = { subscriptionId: 'sub-1', itemId: 'i1' };

    await expect(networks.listNetworks('user-1')).resolves.toEqual([{ id: 'n1' }]);
    await expect(networks.listNetworksByIds(['n1'])).resolves.toEqual([{ id: 'n1' }]);
    await expect(networks.listMembers(['n1'])).resolves.toEqual([{ memberId: 'm1' }]);
    await expect(networks.canAddMembers('user-1')).resolves.toBe(true);
    await expect(networks.getMtu('n1')).resolves.toBe(1420);
    await expect(networks.listReservedCidrs('n1')).resolves.toEqual(['10.0.0.0/8']);
    await expect(networks.listAppliedMemberIds(members)).resolves.toEqual(new Set(['m1']));
    await networks.ensureMember('n1', server, { userId: 'user-1' });

    expect(interconnect.listNetworks).toHaveBeenCalledWith('user-1');
    expect(interconnect.listNetworksByIds).toHaveBeenCalledWith(['n1']);
    expect(interconnect.serverMembers).toHaveBeenCalledWith(['n1']);
    expect(interconnect.canAddMembers).toHaveBeenCalledWith('user-1');
    expect(interconnect.effectiveMtu).toHaveBeenCalledWith('n1');
    expect(interconnect.reservedCidrs).toHaveBeenCalledWith('n1');
    expect(interconnect.membersWithPolicy).toHaveBeenCalledWith(members);
    expect(interconnect.ensureMember).toHaveBeenCalledWith('n1', server, { userId: 'user-1' });
  });

  it('records what a swarm needs as a use of Containers', async () => {
    const networks = new ContainerSwarmNetworksService(interconnect);
    const use = { networkId: 'n1', ref: 's1', label: 'Swarm', ports: [], memberIds: ['m1'] };

    await networks.saveUse(use);
    await networks.removeUse('s1');

    expect(interconnect.setUse).toHaveBeenCalledWith({ ...use, module: 'container-manager' });
    expect(interconnect.removeUse).toHaveBeenCalledWith('container-manager', 's1');
  });

  it('has no networks without Interconnect, and refuses what needs one', async () => {
    const networks = new ContainerSwarmNetworksService();
    const use = { networkId: 'n1', ref: 's1', label: 'Swarm', ports: [], memberIds: [] };

    await expect(networks.listNetworks('user-1')).resolves.toEqual([]);
    await expect(networks.listNetworksByIds(['n1'])).resolves.toEqual([]);
    await expect(networks.listMembers(['n1'])).resolves.toEqual([]);
    await expect(networks.canAddMembers('user-1')).resolves.toBe(false);
    await expect(networks.listReservedCidrs('n1')).resolves.toEqual([]);
    await expect(networks.listAppliedMemberIds([])).resolves.toEqual(new Set());
    await expect(networks.saveUse(use)).resolves.toBeUndefined();
    await expect(networks.removeUse('s1')).resolves.toBeUndefined();
    await expect(networks.getMtu('n1')).rejects.toThrow('No add-on offers private networks');
    await expect(
      networks.ensureMember('n1', { subscriptionId: 'sub-1', itemId: 'i1' }, { userId: 'user-1' }),
    ).rejects.toThrow('No add-on offers private networks');
  });
});
