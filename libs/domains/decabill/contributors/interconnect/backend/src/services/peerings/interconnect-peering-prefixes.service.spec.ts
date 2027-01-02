import {
  peering,
  NETWORK_B,
  createPeeringsWorld,
  type PeeringsWorld,
} from '../../testing/interconnect-peerings.testing';
import { OTHER_USER_ID, USER_ID, network, NETWORK_ID, member } from '../../testing/interconnect-rows.testing';
const customerB = { userId: OTHER_USER_ID, actorUserId: OTHER_USER_ID };
const customerA = { userId: USER_ID, actorUserId: USER_ID };
const active = () =>
  peering({
    status: 'active',
    networkBId: NETWORK_B,
    gatewayBMemberId: 'gw-b',
    prefixesA: ['10.200.0.0/24'],
    prefixesB: ['10.200.1.0/25'],
  });

describe('InterconnectPeeringPrefixesService', () => {
  let world: PeeringsWorld;

  beforeEach(async () => {
    world = await createPeeringsWorld();
  });

  it('refuses public, too large and foreign-overlapping peering prefixes', async () => {
    const { access, networks, members, subnets, peerings, networkA, networkB, services } = world;
    const wide = network({ ipv4Cidr: '10.200.0.0/24' });

    access.writableNetwork.mockResolvedValue(wide);
    subnets.listByNetworkId.mockResolvedValue([{ cidr: '8.8.8.0/24' }, { cidr: 'fc00::/8' }]);

    await expect(
      services.peerings.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: ['8.8.8.0/24'] }, customerA),
    ).rejects.toThrow('is not in private address space');
    await expect(
      services.peerings.createInvitation(NETWORK_ID, { gatewayMemberId: 'gw-a', prefixes: ['fc00::/8'] }, customerA),
    ).rejects.toThrow('too large');

    // Accept: B's prefixes never overlap A's overlay.
    access.writableNetwork.mockResolvedValue(networkB);
    subnets.listByNetworkId.mockResolvedValue([{ cidr: '10.200.0.0/25' }]);
    peerings.findPendingByTokenHash.mockResolvedValue(peering({ prefixesA: ['10.200.0.200/32'] }));
    members.findByIdAndNetworkId.mockResolvedValue(member('gw-b', { networkId: NETWORK_B, role: 'gateway' }));
    networks.findById.mockResolvedValue(networkA);
    await expect(
      services.peerings.accept(
        { token: 'd'.repeat(43), networkId: NETWORK_B, gatewayMemberId: 'gw-b', prefixes: ['10.200.0.0/25'] },
        customerB,
      ),
    ).rejects.toThrow('overlaps 10.200.0.0/24 of the other network');
  });

  describe('changes after the acceptance', () => {
    beforeEach(() => {
      const { access, networks, networkA, networkB } = world;

      access.writableNetwork.mockResolvedValue(networkB);
      networks.findById.mockImplementation(async (id: string) => (id === NETWORK_ID ? networkA : networkB));
    });

    it('stores an extension as a proposal (effective prefixes unchanged, no reconcile)', async () => {
      const { peerings, reconciler, audit, services } = world;

      peerings.findByNetworkIdAndId.mockResolvedValue(active());

      const dto = await services.peeringPrefixes.updatePrefixes(
        NETWORK_B,
        'peering-1',
        { prefixes: ['10.200.1.0/24'] },
        customerB,
      );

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
      const { access, subnets, peerings, reconciler, networkA, services } = world;

      peerings.findByNetworkIdAndId.mockResolvedValue(active());

      await services.peeringPrefixes.updatePrefixes(NETWORK_B, 'peering-1', { prefixes: ['10.200.1.0/26'] }, customerB);
      expect(peerings.updatePrefixes).toHaveBeenCalledWith('peering-1', {
        prefixesB: ['10.200.1.0/26'],
        pendingPrefixesB: null,
      });
      expect(reconciler.trigger).toHaveBeenCalled();

      access.writableNetwork.mockResolvedValue(networkA);
      subnets.listByNetworkId.mockResolvedValue([{ cidr: '10.200.1.0/24' }]);
      await expect(
        services.peeringPrefixes.updatePrefixes(NETWORK_ID, 'peering-1', { prefixes: ['10.200.1.0/24'] }, customerA),
      ).rejects.toThrow('overlaps');
    });

    it('lets the other side confirm (effective, reconciled) or reject a proposal', async () => {
      const { access, peerings, reconciler, audit, networkA, networkB, services } = world;

      access.writableNetwork.mockResolvedValue(networkA);
      peerings.findByNetworkIdAndId.mockResolvedValue({ ...active(), pendingPrefixesB: ['10.200.1.0/24'] });

      const confirmed = await services.peeringPrefixes.confirmPrefixes(NETWORK_ID, 'peering-1', customerA);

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
      await services.peeringPrefixes.rejectPrefixes(NETWORK_ID, 'peering-1', customerA);
      expect(peerings.updatePrefixes).toHaveBeenLastCalledWith('peering-1', { pendingPrefixesB: null });

      // Nothing to confirm, and the proposing side cannot confirm its own proposal.
      peerings.findByNetworkIdAndId.mockResolvedValue(active());
      await expect(services.peeringPrefixes.confirmPrefixes(NETWORK_ID, 'peering-1', customerA)).rejects.toThrow(
        'no open prefix proposal',
      );
      access.writableNetwork.mockResolvedValue(networkB);
      peerings.findByNetworkIdAndId.mockResolvedValue({ ...active(), pendingPrefixesB: ['10.200.1.0/24'] });
      await expect(services.peeringPrefixes.confirmPrefixes(NETWORK_B, 'peering-1', customerB)).rejects.toThrow(
        'no open prefix proposal',
      );
    });
  });
});
