import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  ITEM_2,
  ITEM_ID,
  NETWORK_ID,
  OTHER_USER_ID,
  USER_ID,
  member,
  mockOf,
  network,
} from './__fixtures__/interconnect-service.fixtures';
import { InterconnectPeeringsService, hashPeeringToken, toPeeringDto } from './interconnect-peerings.service';

const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';
const customerB = { userId: OTHER_USER_ID, actorUserId: OTHER_USER_ID };
const customerA = { userId: USER_ID, actorUserId: USER_ID };

function peering(overrides: Record<string, unknown> = {}) {
  return {
    id: 'peering-1',
    networkAId: NETWORK_ID,
    networkBId: null,
    gatewayAMemberId: 'gw-a',
    gatewayBMemberId: null,
    tokenHash: 'x'.repeat(64),
    expiresAt: new Date(Date.now() + 3_600_000),
    status: 'pending',
    prefixesA: ['10.200.0.0/24'],
    prefixesB: [],
    pendingPrefixesA: null,
    pendingPrefixesB: null,
    linkId: null,
    createdByUserId: USER_ID,
    acceptedByUserId: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

describe('InterconnectPeeringsService', () => {
  let access: Record<string, jest.Mock>;
  let networks: Record<string, jest.Mock>;
  let members: Record<string, jest.Mock>;
  let subnets: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let peerings: Record<string, jest.Mock>;
  let topology: Record<string, jest.Mock>;
  let reconciler: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let audit: Record<string, jest.Mock>;
  let emails: Record<string, jest.Mock>;
  let service: InterconnectPeeringsService;
  const networkA = network();
  const networkB = network({ id: NETWORK_B, userId: OTHER_USER_ID, name: 'partner', ipv4Cidr: '10.200.1.0/24' });

  beforeEach(() => {
    access = mockOf(['network', 'writableNetwork', 'assertMemberHostWritable'], {
      network: networkA,
      writableNetwork: networkA,
    });
    networks = mockOf(['findById', 'findByIds'], { findById: networkA, findByIds: [] });
    members = mockOf(['findByIdAndNetworkId', 'findById', 'findByIds'], {
      findByIdAndNetworkId: member('gw-a', { role: 'gateway' }),
      findById: member('gw-a', { role: 'gateway' }),
      findByIds: [member('gw-a', { itemId: ITEM_ID }), member('gw-b', { itemId: ITEM_2 })],
    });
    subnets = mockOf(['findByNetworkId'], { findByNetworkId: [] });
    links = mockOf(['deleteByPeeringId']);
    peerings = mockOf(
      [
        'findByNetworkId',
        'findByNetworkIdAndId',
        'findPendingByTokenHash',
        'countOpenByNetworkId',
        'save',
        'accept',
        'transitionStatus',
        'setLinkId',
        'findById',
        'findExpiredPending',
        'updatePrefixes',
      ],
      {
        findByNetworkId: [],
        countOpenByNetworkId: 0,
        accept: true,
        transitionStatus: true,
        findExpiredPending: [],
        updatePrefixes: true,
      },
    );
    peerings['build'] = jest.fn((params) => peering({ ...params }));
    peerings.save.mockImplementation(async (entity) => entity);
    topology = mockOf(['createPeeringLink'], { createPeeringLink: { id: 'link-p' } });
    reconciler = { trigger: jest.fn() };
    events = mockOf(['peeringRequested', 'peeringAccepted', 'peeringRevoked']);
    audit = mockOf(['record']);
    emails = mockOf(['publishInterconnectPeeringChanged']);
    service = new InterconnectPeeringsService(
      access as never,
      networks as never,
      members as never,
      subnets as never,
      links as never,
      peerings as never,
      topology as never,
      reconciler as never,
      events as never,
      audit as never,
      emails as never,
    );
  });

  it('creates an invitation: token returned once, only its SHA-256 hash stored, expiring', async () => {
    const result = await service.createInvitation(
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
    await expect(
      service.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: ['192.168.1.0/24'] }, customerA),
    ).rejects.toThrow('is not part of the network');

    members.findByIdAndNetworkId.mockResolvedValueOnce(member('m1'));
    await expect(
      service.createInvitation(NETWORK_ID, { gatewayMemberId: 'm1', prefixes: [] }, customerA),
    ).rejects.toThrow('Peerings connect gateway servers');

    peerings.countOpenByNetworkId.mockResolvedValueOnce(8);
    await expect(
      service.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: [] }, customerA),
    ).rejects.toBeInstanceOf(ConflictException);

    process.env['BILLING_INTERCONNECT_PEERING_ENABLED'] = 'false';

    try {
      await expect(
        service.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: [] }, customerA),
      ).rejects.toThrow('Peering is not available');
    } finally {
      delete process.env['BILLING_INTERCONNECT_PEERING_ENABLED'];
    }
  });

  it('accepts once: link between the gateways, both sides reconciled and notified', async () => {
    access.writableNetwork.mockResolvedValue(networkB);
    peerings.findPendingByTokenHash.mockResolvedValue(peering());
    members.findByIdAndNetworkId.mockResolvedValue(
      member('gw-b', { networkId: NETWORK_B, role: 'gateway', itemId: ITEM_2 }),
    );
    members.findById.mockResolvedValue(member('gw-a', { role: 'gateway' }));

    const token = 'a'.repeat(43);
    const result = await service.accept(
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
    expect(emails.publishInterconnectPeeringChanged.mock.calls).toEqual([
      ['interconnect_peering.accepted', USER_ID, { networkName: 'office', peerNetworkName: 'partner' }],
      ['interconnect_peering.accepted', OTHER_USER_ID, { networkName: 'partner', peerNetworkName: 'office' }],
    ]);
    // The other side is reduced to its network name and prefixes.
    expect(result.remote).toEqual({ networkName: 'office', prefixes: ['10.200.0.0/24'], pendingPrefixes: null });
    expect(result).not.toHaveProperty('token');
  });

  it('rejects unknown, used, expired and self invitations and lost races (single use)', async () => {
    access.writableNetwork.mockResolvedValue(networkB);
    const dto = { token: 'b'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: [] };

    peerings.findPendingByTokenHash.mockResolvedValueOnce(null);
    await expect(service.accept(dto, customerB)).rejects.toThrow('The invitation is invalid, used or expired');

    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering({ expiresAt: new Date(Date.now() - 1000) }));
    await expect(service.accept(dto, customerB)).rejects.toBeInstanceOf(BadRequestException);
    expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending'], 'expired');

    access.writableNetwork.mockResolvedValueOnce(networkA);
    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering());
    await expect(service.accept({ ...dto, networkId: NETWORK_ID }, customerA)).rejects.toThrow(
      'A network cannot peer with itself',
    );

    members.findByIdAndNetworkId.mockResolvedValue(member('gw-b', { networkId: NETWORK_B, role: 'gateway' }));
    peerings.findPendingByTokenHash.mockResolvedValueOnce(peering());
    peerings.accept.mockResolvedValueOnce(false);
    await expect(service.accept(dto, customerB)).rejects.toThrow('The invitation is invalid, used or expired');
    expect(topology.createPeeringLink).not.toHaveBeenCalled();
  });

  it('refuses overlapping networks', async () => {
    access.writableNetwork.mockResolvedValue(
      network({ id: NETWORK_B, userId: OTHER_USER_ID, ipv4Cidr: '10.200.0.0/16' }),
    );
    peerings.findPendingByTokenHash.mockResolvedValue(peering());

    await expect(
      service.accept({ token: 'c'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: [] }, customerB),
    ).rejects.toThrow('The two networks overlap');
  });

  it('revokes from either side: links removed, gateways reconciled, both owners notified', async () => {
    peerings.findByNetworkIdAndId.mockResolvedValue(
      peering({ status: 'active', networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' }),
    );
    networks.findById.mockResolvedValue(networkB);

    await service.revoke(NETWORK_ID, 'peering-1', customerA);

    expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending', 'active'], 'revoked');
    expect(links.deleteByPeeringId).toHaveBeenCalledWith('peering-1');
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);
    expect(events.peeringRevoked).toHaveBeenCalledWith(USER_ID, expect.anything());
    expect(events.peeringRevoked).toHaveBeenCalledWith(OTHER_USER_ID, expect.anything());
    // Only the other side is emailed (the revoking side triggered it).
    expect(emails.publishInterconnectPeeringChanged.mock.calls).toEqual([
      ['interconnect_peering.revoked', OTHER_USER_ID, { networkName: 'partner', peerNetworkName: 'office' }],
    ]);

    peerings.transitionStatus.mockResolvedValueOnce(false);
    await expect(service.revoke(NETWORK_ID, 'peering-1', customerA)).rejects.toThrow('The peering is no longer open');
  });

  it('emails both sides on an administrator revocation, nobody for a pending invitation, and survives mail errors', async () => {
    peerings.findByNetworkIdAndId.mockResolvedValue(
      peering({ status: 'active', networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' }),
    );
    networks.findById.mockResolvedValue(networkB);
    emails.publishInterconnectPeeringChanged.mockRejectedValue(new Error('smtp down'));

    await expect(service.revoke(NETWORK_ID, 'peering-1', { asAdmin: true, actorUserId: 'admin' })).resolves.toBe(
      undefined,
    );
    expect(emails.publishInterconnectPeeringChanged.mock.calls.map((call) => call[1])).toEqual([
      OTHER_USER_ID,
      USER_ID,
    ]);

    emails.publishInterconnectPeeringChanged.mockClear();
    peerings.findByNetworkIdAndId.mockResolvedValue(peering());
    await service.revoke(NETWORK_ID, 'peering-1', customerA);
    expect(emails.publishInterconnectPeeringChanged).not.toHaveBeenCalled();
  });

  it('refuses public, too large and foreign-overlapping peering prefixes', async () => {
    const wide = network({ ipv4Cidr: '10.200.0.0/24' });

    access.writableNetwork.mockResolvedValue(wide);
    subnets.findByNetworkId.mockResolvedValue([{ cidr: '8.8.8.0/24' }, { cidr: 'fc00::/8' }]);

    await expect(
      service.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: ['8.8.8.0/24'] }, customerA),
    ).rejects.toThrow('is not in private address space');
    await expect(
      service.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: ['fc00::/8'] }, customerA),
    ).rejects.toThrow('too large');

    // Accept: B's prefixes never overlap A's overlay.
    access.writableNetwork.mockResolvedValue(networkB);
    subnets.findByNetworkId.mockResolvedValue([{ cidr: '10.200.0.0/25' }]);
    peerings.findPendingByTokenHash.mockResolvedValue(peering({ prefixesA: ['10.200.0.200/32'] }));
    members.findByIdAndNetworkId.mockResolvedValue(member('gw-b', { networkId: NETWORK_B, role: 'gateway' }));
    networks.findById.mockResolvedValue(networkA);
    await expect(
      service.accept(
        { token: 'd'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: ['10.200.0.0/25'] },
        customerB,
      ),
    ).rejects.toThrow('overlaps 10.200.0.0/24 of the other network');
  });

  describe('prefix changes of an accepted peering', () => {
    const active = () =>
      peering({
        status: 'active',
        networkBId: NETWORK_B,
        gatewayBMemberId: 'gw-b',
        prefixesA: ['10.200.0.0/24'],
        prefixesB: ['10.200.1.0/25'],
      });

    beforeEach(() => {
      access.writableNetwork.mockResolvedValue(networkB);
      networks.findById.mockImplementation(async (id: string) => (id === NETWORK_ID ? networkA : networkB));
    });

    it('stores an extension as a proposal (effective prefixes unchanged, no reconcile)', async () => {
      peerings.findByNetworkIdAndId.mockResolvedValue(active());

      const dto = await service.updatePrefixes(NETWORK_B, 'peering-1', { prefixes: ['10.200.1.0/24'] }, customerB);

      expect(peerings.updatePrefixes).toHaveBeenCalledWith('peering-1', { pendingPrefixesB: ['10.200.1.0/24'] });
      expect(dto).toMatchObject({ prefixes: ['10.200.1.0/25'], pendingPrefixes: ['10.200.1.0/24'] });
      expect(reconciler.trigger).not.toHaveBeenCalled();
      expect(audit.record).toHaveBeenCalledWith(
        OTHER_USER_ID,
        customerB,
        expect.objectContaining({ action: 'prefixes_proposed' }),
      );
    });

    it('applies reductions at once and refuses overlaps with the other side', async () => {
      peerings.findByNetworkIdAndId.mockResolvedValue(active());

      await service.updatePrefixes(NETWORK_B, 'peering-1', { prefixes: ['10.200.1.0/26'] }, customerB);
      expect(peerings.updatePrefixes).toHaveBeenCalledWith('peering-1', {
        prefixesB: ['10.200.1.0/26'],
        pendingPrefixesB: null,
      });
      expect(reconciler.trigger).toHaveBeenCalled();

      access.writableNetwork.mockResolvedValue(networkA);
      subnets.findByNetworkId.mockResolvedValue([{ cidr: '10.200.1.0/24' }]);
      await expect(
        service.updatePrefixes(NETWORK_ID, 'peering-1', { prefixes: ['10.200.1.0/24'] }, customerA),
      ).rejects.toThrow('overlaps');
    });

    it('lets the other side confirm (effective, reconciled) or reject a proposal', async () => {
      access.writableNetwork.mockResolvedValue(networkA);
      peerings.findByNetworkIdAndId.mockResolvedValue({ ...active(), pendingPrefixesB: ['10.200.1.0/24'] });

      const confirmed = await service.confirmPrefixes(NETWORK_ID, 'peering-1', customerA);

      expect(peerings.updatePrefixes).toHaveBeenCalledWith('peering-1', {
        prefixesB: ['10.200.1.0/24'],
        pendingPrefixesB: null,
      });
      expect(confirmed.remote).toEqual({ networkName: 'partner', prefixes: ['10.200.1.0/24'], pendingPrefixes: null });
      expect(reconciler.trigger).toHaveBeenCalled();
      expect(audit.record).toHaveBeenCalledWith(
        USER_ID,
        customerA,
        expect.objectContaining({ action: 'prefixes_confirmed' }),
      );

      peerings.findByNetworkIdAndId.mockResolvedValue({ ...active(), pendingPrefixesB: ['10.200.1.0/24'] });
      await service.rejectPrefixes(NETWORK_ID, 'peering-1', customerA);
      expect(peerings.updatePrefixes).toHaveBeenLastCalledWith('peering-1', { pendingPrefixesB: null });

      // Nothing to confirm, and the proposing side cannot confirm its own proposal.
      peerings.findByNetworkIdAndId.mockResolvedValue(active());
      await expect(service.confirmPrefixes(NETWORK_ID, 'peering-1', customerA)).rejects.toThrow(
        'no open prefix proposal',
      );
      access.writableNetwork.mockResolvedValue(networkB);
      peerings.findByNetworkIdAndId.mockResolvedValue({ ...active(), pendingPrefixesB: ['10.200.1.0/24'] });
      await expect(service.confirmPrefixes(NETWORK_B, 'peering-1', customerB)).rejects.toThrow(
        'no open prefix proposal',
      );
    });
  });

  it('expires pending invitations', async () => {
    peerings.findExpiredPending.mockResolvedValue([peering()]);

    expect(await service.expirePending(new Date())).toBe(1);
  });

  it('shows the other side as name and prefixes only, never its gateway', () => {
    const dto = toPeeringDto(
      peering({
        status: 'active',
        networkBId: NETWORK_B,
        gatewayBMemberId: 'gw-b',
        prefixesB: ['10.200.1.0/24'],
      }) as never,
      NETWORK_B,
      new Map([[NETWORK_ID, networkA]]),
    );

    expect(dto).toMatchObject({ side: 'b', gatewayMemberId: 'gw-b', prefixes: ['10.200.1.0/24'] });
    expect(dto.remote).toEqual({ networkName: 'office', prefixes: ['10.200.0.0/24'], pendingPrefixes: null });
    expect(JSON.stringify(dto)).not.toContain('gw-a');
  });
});
