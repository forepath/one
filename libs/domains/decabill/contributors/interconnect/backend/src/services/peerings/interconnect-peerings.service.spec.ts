import { ConflictException, BadRequestException } from '@nestjs/common';

import {
  createPeeringsWorld,
  peering,
  NETWORK_B,
  type PeeringsWorld,
} from '../../testing/interconnect-peerings.testing';
import {
  OTHER_USER_ID,
  USER_ID,
  NETWORK_ID,
  member,
  ITEM_2,
  ITEM_ID,
  network,
} from '../../testing/interconnect-rows.testing';
import { hashPeeringToken } from '../../utils/interconnect-peerings.utils';

const customerB = { userId: OTHER_USER_ID, actorUserId: OTHER_USER_ID };
const customerA = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectPeeringsService', () => {
  let world: PeeringsWorld;

  beforeEach(async () => {
    world = await createPeeringsWorld();
  });

  it('creates an invitation: token returned once, only its SHA-256 hash stored, expiring', async () => {
    const { peerings, events, audit, services } = world;
    const result = await services.peerings.createInvitation(
      NETWORK_ID,
      { gatewayMemberId: 'gw-a', prefixes: ['10.200.0.0/24'] },
      customerA,
    );

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stored = peerings.build.mock.calls[0][0];

    expect(stored.tokenHash).toBe(hashPeeringToken(result.token));
    expect(JSON.stringify(peerings.build.mock.calls)).not.toContain(result.token);
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now() + 71 * 3_600_000);
    expect(events.peeringRequested).toHaveBeenCalledWith(USER_ID, { peeringId: 'peering-1', networkId: NETWORK_ID });
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(result.token);
  });

  it('refuses prefixes outside the network, non-gateways and the limit; disabled by setting', async () => {
    const { members, peerings, services } = world;

    await expect(
      services.peerings.createInvitation(
        NETWORK_ID,
        { gatewayMemberId: 'gw-a', prefixes: ['192.168.1.0/24'] },
        customerA,
      ),
    ).rejects.toThrow('is not part of the network');

    members.findByIdAndNetworkId.mockResolvedValueOnce(member('m1'));
    await expect(
      services.peerings.createInvitation(NETWORK_ID, { gatewayMemberId: 'm1', prefixes: [] }, customerA),
    ).rejects.toThrow('Peerings connect gateway servers');

    peerings.countOpenByNetworkId.mockResolvedValueOnce(8);
    await expect(
      services.peerings.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: [] }, customerA),
    ).rejects.toBeInstanceOf(ConflictException);

    process.env['BILLING_INTERCONNECT_PEERING_ENABLED'] = 'false';

    try {
      await expect(
        services.peerings.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: [] }, customerA),
      ).rejects.toThrow('Peering is not available');
    } finally {
      delete process.env['BILLING_INTERCONNECT_PEERING_ENABLED'];
    }
  });

  it('accepts once: link between the gateways, both sides reconciled and notified', async () => {
    const { access, members, peerings, topology, reconciler, events, networkA, networkB, services } = world;

    access.writableNetwork.mockResolvedValue(networkB);
    peerings.findPendingByTokenHash.mockResolvedValue(peering());
    members.findByIdAndNetworkId.mockResolvedValue(
      member('gw-b', { networkId: NETWORK_B, role: 'gateway', itemId: ITEM_2 }),
    );
    members.findById.mockResolvedValue(member('gw-a', { role: 'gateway' }));

    const token = 'a'.repeat(43);
    const result = await services.peerings.accept(
      { token, networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: ['10.200.1.0/24'] },
      customerB,
    );

    expect(peerings.findPendingByTokenHash).toHaveBeenCalledWith(hashPeeringToken(token));
    expect(peerings.accept).toHaveBeenCalledWith(
      'peering-1',
      expect.objectContaining({ networkBId: NETWORK_B, gatewayBMemberId: 'gw-b', prefixesB: ['10.200.1.0/24'] }),
    );
    expect(topology.createPeeringLink).toHaveBeenCalledWith(
      networkA,
      'peering-1',
      expect.objectContaining({ id: 'gw-a' }),
      expect.objectContaining({ id: 'gw-b' }),
    );
    expect(peerings.setLinkId).toHaveBeenCalledWith('peering-1', 'link-p');
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);
    expect(events.peeringAccepted).toHaveBeenCalledTimes(2);
    // Both owners get an email naming their own network and the other one.
    expect(events.peeringAccepted.mock.calls.map((call) => [call[0], call[2]])).toEqual([
      [USER_ID, { networkName: 'office', peerNetworkName: 'partner' }],
      [OTHER_USER_ID, { networkName: 'partner', peerNetworkName: 'office' }],
    ]);
    // The other side is reduced to its network name and prefixes.
    expect(result.remote).toEqual({ networkName: 'office', prefixes: ['10.200.0.0/24'], pendingPrefixes: null });
    expect(result).not.toHaveProperty('token');
  });

  it('rejects unknown, used, expired and self invitations and lost races (single use)', async () => {
    const { access, members, peerings, topology, networkA, networkB, services } = world;

    access.writableNetwork.mockResolvedValue(networkB);
    const dto = { token: 'b'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: [] };

    peerings.findPendingByTokenHash.mockResolvedValueOnce(null);
    await expect(services.peerings.accept(dto, customerB)).rejects.toThrow(
      'The invitation is invalid, used or expired',
    );

    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering({ expiresAt: new Date(Date.now() - 1000) }));
    await expect(services.peerings.accept(dto, customerB)).rejects.toBeInstanceOf(BadRequestException);
    expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending'], 'expired');

    access.writableNetwork.mockResolvedValueOnce(networkA);
    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering());
    await expect(services.peerings.accept({ ...dto, networkId: NETWORK_ID }, customerA)).rejects.toThrow(
      'A network cannot peer with itself',
    );

    members.findByIdAndNetworkId.mockResolvedValue(member('gw-b', { networkId: NETWORK_B, role: 'gateway' }));
    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering());
    peerings.accept.mockResolvedValueOnce(false);
    await expect(services.peerings.accept(dto, customerB)).rejects.toThrow(
      'The invitation is invalid, used or expired',
    );
    expect(topology.createPeeringLink).not.toHaveBeenCalled();
  });

  it('refuses overlapping networks', async () => {
    const { access, peerings, services } = world;

    access.writableNetwork.mockResolvedValue(
      network({ id: NETWORK_B, userId: OTHER_USER_ID, ipv4Cidr: '10.200.0.0/16' }),
    );
    peerings.findPendingByTokenHash.mockResolvedValue(peering());

    await expect(
      services.peerings.accept(
        { token: 'c'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: [] },
        customerB,
      ),
    ).rejects.toThrow('The two networks overlap');
  });
});
