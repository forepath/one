import { HOST_TUNNELS, NETWORK_INTERFACE_OWNERS } from '@decabill/network-manager-api';

import { INTERCONNECT_NETWORK_AREA, InterconnectTunnels } from './interconnect-network.area';

describe('INTERCONNECT_NETWORK_AREA', () => {
  it('names the owner of its interfaces and lists its tunnels', () => {
    expect(INTERCONNECT_NETWORK_AREA.contributes?.map(({ type, value }) => [type, value])).toEqual([
      [NETWORK_INTERFACE_OWNERS.id, { prefix: 'dic-', label: 'Interconnect' }],
      [HOST_TUNNELS.id, InterconnectTunnels],
    ]);
  });

  it('asks the topology for the tunnels of a service', async () => {
    const topology = { tunnels: jest.fn().mockResolvedValue([]) };

    await expect(new InterconnectTunnels(topology as never).listTunnels('item-1')).resolves.toEqual([]);
    expect(topology.tunnels).toHaveBeenCalledWith('item-1');
  });
});
