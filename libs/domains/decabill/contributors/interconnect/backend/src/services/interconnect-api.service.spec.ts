import {
  ITEM_ID,
  link,
  member,
  mockOf,
  network,
  NETWORK_ID,
  SUB_ID,
  USER_ID,
} from '../testing/interconnect-rows.testing';

import { InterconnectApiService } from './interconnect-api.service';

export const PORTS = [{ protocol: 'tcp' as const, portFrom: 2377, portTo: 2377 }];

describe('InterconnectApiService', () => {
  const networks = mockOf(['listByUserId', 'listByIds', 'listCidrs']);
  const members = mockOf(['listByNetworkIds', 'findByNetworkIdAndItemId']);
  const links = mockOf(['listByNetworkIds']);
  const subnets = mockOf(['listByNetworkIds']);
  const peerings = mockOf(['listActiveByNetworkIds']);
  const uses = mockOf(['findByRef', 'upsert', 'deleteByRef']);
  const access = mockOf(['customerState']);
  const service = mockOf(['addServerMember']);
  const reconciler = mockOf(['triggerNetwork']);
  const desiredState = mockOf(['isApplied']);
  const api = new InterconnectApiService(
    networks as never,
    members as never,
    links as never,
    subnets as never,
    peerings as never,
    uses as never,
    access as never,
    service as never,
    reconciler as never,
    desiredState as never,
  );
  const use = {
    networkId: NETWORK_ID,
    module: 'container-manager',
    ref: 's1',
    label: 'Swarm a',
    memberIds: ['m1'],
    ports: PORTS,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    networks.listByUserId.mockResolvedValue([network()]);
    networks.listByIds.mockResolvedValue([network()]);
    networks.listCidrs.mockResolvedValue([{ id: NETWORK_ID, ipv4Cidr: '10.200.0.0/24' }]);
    members.listByNetworkIds.mockResolvedValue([
      member('m1'),
      member('x1', { kind: 'external', itemId: null, subscriptionId: null }),
    ]);
    links.listByNetworkIds.mockResolvedValue([]);
    subnets.listByNetworkIds.mockResolvedValue([{ cidr: '192.168.7.0/24' }]);
    peerings.listActiveByNetworkIds.mockResolvedValue([]);
    uses.findByRef.mockResolvedValue(null);
  });

  it('lists networks and their servers without external devices', async () => {
    expect(await api.listNetworks(USER_ID)).toEqual([
      { id: NETWORK_ID, userId: USER_ID, name: 'office', ipv4Cidr: '10.200.0.0/24' },
    ]);
    expect(await api.serverMembers([NETWORK_ID])).toEqual([
      { memberId: 'm1', networkId: NETWORK_ID, itemId: ITEM_ID, address: '10.200.0.1', status: 'active' },
    ]);
  });

  it('uses the smallest link MTU of the network', async () => {
    expect(await api.effectiveMtu(NETWORK_ID)).toBe(1420);
    networks.listByIds.mockResolvedValue([network({ defaultTransport: 'gre' })]);
    links.listByNetworkIds.mockResolvedValue([link('l1', 'a', 'b', { transport: 'vxlan' })]);
    expect(await api.effectiveMtu(NETWORK_ID)).toBe(1450);
    networks.listByIds.mockResolvedValue([network({ mtu: 1300 })]);
    expect(await api.effectiveMtu(NETWORK_ID)).toBe(1300);
  });

  it('reserves the pool, all networks, announced subnets and peered prefixes', async () => {
    peerings.listActiveByNetworkIds.mockResolvedValue([
      { networkAId: NETWORK_ID, networkBId: 'n2', prefixesA: [], prefixesB: ['10.9.0.0/24'] },
    ]);

    expect(await api.reservedCidrs(NETWORK_ID)).toEqual([
      '10.200.0.0/16',
      '10.200.0.0/24',
      '192.168.7.0/24',
      '10.9.0.0/24',
    ]);
    expect(subnets.listByNetworkIds).toHaveBeenCalledWith([NETWORK_ID, 'n2']);
  });

  it('adds a server only when it is no member yet', async () => {
    const target = { subscriptionId: SUB_ID, itemId: ITEM_ID };

    members.findByNetworkIdAndItemId.mockResolvedValueOnce(member('m1'));
    await api.ensureMember(NETWORK_ID, target, { userId: USER_ID });
    expect(service.addServerMember).not.toHaveBeenCalled();

    members.findByNetworkIdAndItemId.mockResolvedValueOnce(null);
    await api.ensureMember(NETWORK_ID, target, { userId: USER_ID });
    expect(service.addServerMember).toHaveBeenCalledWith(NETWORK_ID, target, { userId: USER_ID });
  });

  it('may add members only with Interconnect active and writable', async () => {
    access.customerState.mockResolvedValueOnce({ readOnly: false, serviceRequired: false });
    expect(await api.canAddMembers(USER_ID)).toBe(true);
    access.customerState.mockResolvedValueOnce({ readOnly: true, serviceRequired: false });
    expect(await api.canAddMembers(USER_ID)).toBe(false);
  });

  it('records uses and reconciles only when members or ports change', async () => {
    await api.setUse({ ...use, memberIds: [] });
    expect(uses.upsert).toHaveBeenCalledTimes(1);
    expect(reconciler.triggerNetwork).not.toHaveBeenCalled();

    const stored = { networkId: NETWORK_ID, label: 'Swarm a', memberIds: ['m1'], ports: PORTS };

    uses.findByRef.mockResolvedValue(stored);
    await api.setUse(use);
    expect(uses.upsert).toHaveBeenCalledTimes(1);

    await api.setUse({ ...use, label: 'Swarm b' });
    expect(uses.upsert).toHaveBeenCalledTimes(2);
    expect(reconciler.triggerNetwork).not.toHaveBeenCalled();

    await api.setUse({ ...use, memberIds: ['m1', 'm2'] });
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });

  it('names the members whose servers run the current policy', async () => {
    desiredState.isApplied.mockImplementation(async (itemId: string) => itemId === 'i2');

    expect([
      ...(await api.membersWithPolicy([
        { memberId: 'm1', itemId: 'i1' },
        { memberId: 'm2', itemId: 'i2' },
      ])),
    ]).toEqual(['m2']);
  });

  it('removes a use and closes its ports', async () => {
    await api.removeUse('container-manager', 's1');
    expect(uses.deleteByRef).not.toHaveBeenCalled();

    uses.findByRef.mockResolvedValue({ networkId: NETWORK_ID, memberIds: ['m1'] });
    await api.removeUse('container-manager', 's1');
    expect(uses.deleteByRef).toHaveBeenCalledWith('container-manager', 's1');
    expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
  });
});
