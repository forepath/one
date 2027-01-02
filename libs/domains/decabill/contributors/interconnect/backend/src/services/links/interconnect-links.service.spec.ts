import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import {
  USER_ID,
  link,
  member,
  NETWORK_ID,
  ITEM_2,
  network,
  OTHER_USER_ID,
} from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };
const PSK = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=';

describe('InterconnectLinksService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('rotates pre-shared keys: external ends need the browser key, nothing is stored', async () => {
    const { members, links, secrets, services } = world;

    links.findById.mockResolvedValue(link('l1', 'hub', 'x', { pskEnabled: true, pskGeneration: 1, pskAppliedA: 1 }));
    members.listByIds.mockResolvedValue([
      member('hub', { role: 'hub' }),
      member('x', { kind: 'external', itemId: null }),
    ]);

    await expect(services.links.rotatePsk(NETWORK_ID, 'l1', {}, customer)).rejects.toThrow('presharedKey is required');

    const result = await services.links.rotatePsk(NETWORK_ID, 'l1', { presharedKey: PSK }, customer);

    expect(result.pskEnabled).toBe(true);
    expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ pskGeneration: 2 }));
    expect(links.markPskApplied).toHaveBeenCalledWith('l1', 'b', 2);
    expect(secrets.psk('l1', 2, false)).toBe(PSK);
    expect(JSON.stringify(links.save.mock.calls)).not.toContain(PSK);
  });

  it('pins transport and underlay of links (private only when both servers share a private network)', async () => {
    const { members, links, services } = world;

    links.findById.mockResolvedValue(link('l1', 'a', 'b'));
    members.listByIds.mockResolvedValue([member('a'), member('b', { itemId: ITEM_2 })]);

    await services.links.updateLink(NETWORK_ID, 'l1', { transport: 'gre' }, customer);
    expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ transport: 'gre', transportPinned: true }));

    // A keyed link that changes its transport is rebuilt: new pre-shared key generation for both ends.
    links.findById.mockResolvedValue(link('l1', 'a', 'b', { pskEnabled: true, pskGeneration: 2, pskAppliedA: 2 }));
    await services.links.updateLink(NETWORK_ID, 'l1', { transport: 'vxlan' }, customer);
    expect(links.save).toHaveBeenLastCalledWith(expect.objectContaining({ transport: 'vxlan', pskGeneration: 3 }));

    links.findById.mockResolvedValue(link('l1', 'a', 'b', { pskEnabled: true, pskGeneration: 2 }));
    await services.links.updateLink(NETWORK_ID, 'l1', { transport: 'wireguard' }, customer);
    expect(links.save).toHaveBeenLastCalledWith(expect.objectContaining({ pskGeneration: 2 }));

    links.findById.mockResolvedValue(link('l1', 'a', 'b'));
    await expect(services.links.updateLink(NETWORK_ID, 'l1', { underlay: 'private' }, customer)).rejects.toThrow(
      'The two servers share no private network',
    );

    links.findById.mockResolvedValue(link('l1', 'a', 'x'));
    members.listByIds.mockResolvedValue([member('a'), member('x', { kind: 'external', itemId: null })]);
    await expect(services.links.updateLink(NETWORK_ID, 'l1', { transport: 'vxlan' }, customer)).rejects.toThrow(
      'External devices and peerings use WireGuard',
    );
  });

  it('keeps peering links read-only for the accepting side and hides the other end', async () => {
    const { access, members, links, services } = world;
    const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';
    const peeringLink = link('pl', 'gw-a', 'gw-b', {
      peeringId: 'peering-1',
      pskEnabled: true,
      endpointPinA: '198.51.100.10',
      endpointPinB: '203.0.113.20',
    });

    access.writableNetwork.mockResolvedValue(network({ id: NETWORK_B, userId: OTHER_USER_ID }));
    access.network.mockResolvedValue(network({ id: NETWORK_B, userId: OTHER_USER_ID }));
    links.findById.mockResolvedValue(peeringLink);
    members.listByIds.mockResolvedValue([
      member('gw-a', { role: 'gateway' }),
      member('gw-b', { networkId: NETWORK_B, role: 'gateway', itemId: ITEM_2 }),
    ]);

    for (const call of [
      () => services.links.updateLink(NETWORK_B, 'pl', { pskEnabled: false }, { userId: OTHER_USER_ID }),
      () => services.links.rotatePsk(NETWORK_B, 'pl', {}, { userId: OTHER_USER_ID }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INTERCONNECT_PEERING_LINK_READ_ONLY' }),
      });
    }

    expect(links.save).not.toHaveBeenCalled();

    // Administrators may.
    await expect(
      services.links.updateLink(NETWORK_B, 'pl', { pskEnabled: false }, { asAdmin: true, actorUserId: 'admin' }),
    ).resolves.toMatchObject({ id: 'pl', memberAId: 'gw-a' });

    // The accepting side sees its own end only.
    members.listByNetworkId.mockResolvedValue([member('gw-b', { networkId: NETWORK_B, role: 'gateway' })]);
    links.listByMemberIds.mockResolvedValue([peeringLink]);

    const [dto] = await services.links.listLinks(NETWORK_B, { userId: OTHER_USER_ID });

    expect(dto).toMatchObject({
      networkId: NETWORK_B,
      memberAId: null,
      memberBId: 'gw-b',
      endpointA: null,
      portA: null,
      endpointB: '203.0.113.20',
      endpointPinA: null,
      endpointPinB: '203.0.113.20',
      readOnly: true,
    });
    expect(JSON.stringify(dto)).not.toContain('gw-a');
    expect(JSON.stringify(dto)).not.toContain('198.51.100.10');
    expect(JSON.stringify(dto)).not.toContain(NETWORK_ID);
  });
});
