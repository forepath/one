import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, KEY_X, link, NETWORK_ID } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };
const PSK = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=';

describe('InterconnectExternalMembersService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('adds an external device by public key only, with the browser pre-shared key relayed in memory', async () => {
    const { members, links, changes, topology, secrets, services } = world;
    const hub = member('hub', { role: 'hub' });

    members.listByNetworkId
      .mockResolvedValueOnce([hub])
      .mockResolvedValueOnce([hub, member('new', { kind: 'external', itemId: null, publicKey: KEY_X })]);
    topology.syncNetwork.mockResolvedValueOnce({
      created: [link('l1', 'hub', 'new', { pskEnabled: false })],
      removed: [],
      updated: [],
      itemIds: [],
    });

    const result = await services.externalMembers.addExternalMember(
      NETWORK_ID,
      { name: 'laptop', publicKey: KEY_X, pskEnabled: true, presharedKey: PSK },
      customer,
    );

    expect(result.member).toMatchObject({ kind: 'external', status: 'active', publicKey: KEY_X });
    expect(result.config.addresses).toEqual(['10.200.0.1/32']);
    expect(JSON.stringify(result)).not.toContain('PrivateKey');
    expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1', pskEnabled: true, pskGeneration: 1 }));
    expect(secrets.psk('l1', 1, false)).toBe(PSK);
    expect(JSON.stringify([links.save.mock.calls, members.save.mock.calls, changes.create.mock.calls])).not.toContain(
      PSK,
    );
  });

  it('refuses external devices without a hub or gateway and duplicate public keys', async () => {
    const { members, services } = world;

    await expect(
      services.externalMembers.addExternalMember(NETWORK_ID, { name: 'x', publicKey: KEY_X }, customer),
    ).rejects.toThrow('External members need a hub or gateway server in the network');

    members.listByNetworkId.mockResolvedValue([member('hub', { role: 'hub', publicKey: KEY_X })]);
    await expect(
      services.externalMembers.addExternalMember(NETWORK_ID, { name: 'x', publicKey: KEY_X }, customer),
    ).rejects.toThrow('This public key is used by another member');
  });
});
