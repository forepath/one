import { createNetworksWorld } from '../../testing/interconnect-networks.testing';
import { network, NETWORK_ID, USER_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectHistoryService', () => {
  it('shows the history only to somebody who may see the network', async () => {
    const { access, changes, services } = await createNetworksWorld();
    const customer = { userId: USER_ID };

    await expect(services.history.listHistory(NETWORK_ID, customer)).resolves.toEqual([]);
    expect(changes.listRecentByNetworkId).toHaveBeenCalledWith(NETWORK_ID, 50);

    access.network.mockRejectedValue(new Error('Network not found'));
    await expect(services.history.listHistory(NETWORK_ID, customer)).rejects.toThrow('Network not found');
  });

  it('keeps who changed something', async () => {
    const { changes, services } = await createNetworksWorld();

    await services.history.record(network(), { asAdmin: true, actorUserId: 'admin' }, 'policy.update', { rules: 2 });

    expect(changes.create).toHaveBeenCalledWith({
      networkId: NETWORK_ID,
      memberId: null,
      kind: 'policy.update',
      details: { rules: 2 },
      actorUserId: 'admin',
      asAdmin: true,
      status: 'applied',
    });
  });
});
