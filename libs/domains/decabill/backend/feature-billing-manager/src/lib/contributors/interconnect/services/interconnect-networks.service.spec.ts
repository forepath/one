import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import {
  ITEM_2,
  ITEM_ID,
  KEY_B,
  KEY_X,
  NETWORK_ID,
  OTHER_USER_ID,
  SUB_2,
  SUB_ID,
  USER_ID,
  interconnectRow,
  item,
  link,
  member,
  mockOf,
  network,
  summary,
} from './__fixtures__/interconnect-service.fixtures';
import { InterconnectNetworksService } from './interconnect-networks.service';
import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

const customer = { userId: USER_ID, actorUserId: USER_ID };
const PSK = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=';

describe('InterconnectNetworksService', () => {
  let access: Record<string, jest.Mock>;
  let networks: Record<string, jest.Mock>;
  let members: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let subnets: Record<string, jest.Mock>;
  let policy: Record<string, jest.Mock>;
  let bgp: Record<string, jest.Mock>;
  let peerings: Record<string, jest.Mock>;
  let changes: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let ula: Record<string, jest.Mock>;
  let subscriptions: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let addons: Record<string, jest.Mock>;
  let topology: {
    syncNetwork: jest.Mock;
    refreshLinksOf: jest.Mock;
    desiredPairs: jest.Mock;
    endpointInfos: jest.Mock;
    stalePinWarnings: jest.Mock;
  };
  let reconciler: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let audit: Record<string, jest.Mock>;
  let secrets: InterconnectTransitSecretsService;
  let service: InterconnectNetworksService;

  beforeEach(() => {
    access = mockOf(
      [
        'network',
        'writableNetwork',
        'preparableNetwork',
        'assertCanPrepare',
        'customerState',
        'assertMemberHostWritable',
      ],
      {
        network: network(),
        writableNetwork: network(),
        preparableNetwork: network(),
        customerState: { readOnly: false, serviceRequired: false },
      },
    );
    networks = mockOf(
      [
        'countByUserId',
        'findByUserIdAndName',
        'findAllCidrs',
        'save',
        'findById',
        'findByIds',
        'findByUserId',
        'findUsedAsns',
        'deleteById',
        'findPage',
      ],
      {
        countByUserId: 0,
        findAllCidrs: [],
        findByIds: [network()],
        findByUserId: [network()],
        findUsedAsns: [],
        findById: network(),
      },
    );
    networks['build'] = jest.fn((params) => network({ ...params, id: NETWORK_ID }));
    networks.save.mockImplementation(async (entity) => entity);
    members = mockOf(
      [
        'findByNetworkId',
        'findByNetworkIds',
        'findByNetworkIdAndItemId',
        'findByItemId',
        'findByIdAndNetworkId',
        'findById',
        'findByIds',
        'findByItemIds',
        'save',
        'deleteById',
      ],
      { findByNetworkId: [], findByNetworkIds: [], findByItemId: [], findByIds: [], findByItemIds: [] },
    );
    members['build'] = jest.fn((params) => member('new', params));
    members.save.mockImplementation(async (entity) => entity);
    links = mockOf(
      [
        'findByNetworkId',
        'findByNetworkIds',
        'findByMemberIds',
        'findById',
        'save',
        'markPskApplied',
        'deleteByPeeringId',
      ],
      {
        findByNetworkId: [],
        findByNetworkIds: [],
        findByMemberIds: [],
      },
    );
    links.save.mockImplementation(async (entity) => entity);
    subnets = mockOf(
      [
        'findByNetworkId',
        'findByNetworkIds',
        'findByMemberId',
        'countByMemberId',
        'findByIdAndNetworkId',
        'save',
        'deleteById',
      ],
      {
        findByNetworkId: [],
        findByMemberId: [],
        countByMemberId: 0,
      },
    );
    subnets['build'] = jest.fn((params) => ({ id: 'subnet-1', createdAt: new Date(), ...params }));
    subnets.save.mockImplementation(async (entity) => entity);
    policy = mockOf(['findByNetworkId', 'replaceForNetwork', 'deleteByRef'], { findByNetworkId: [] });
    bgp = mockOf(['findByNetworkId', 'countByMemberId', 'save', 'findByIdAndNetworkId', 'deleteById'], {
      findByNetworkId: [],
      countByMemberId: 0,
    });
    bgp['build'] = jest.fn((params) => ({ id: 'eeeeeeee-0000-4000-8000-000000000001', ...params }));
    bgp.save.mockImplementation(async (entity) => entity);
    peerings = mockOf(['findByNetworkId', 'transitionStatus'], { findByNetworkId: [], transitionStatus: true });
    changes = mockOf(['create', 'findRecentByNetworkId'], { findRecentByNetworkId: [] });
    summaries = mockOf(['findByItemId', 'findByItemIds'], { findByItemId: summary(), findByItemIds: [] });
    ula = mockOf(['ensurePrefix'], { ensurePrefix: 'fd12:3456:789a::/48' });
    subscriptions = mockOf(['findById'], { findById: { id: SUB_ID, userId: USER_ID, status: 'active' } });
    items = mockOf(['findByIdAndSubscriptionId', 'findLiveProvisionedWithActiveModule'], {
      findByIdAndSubscriptionId: item(),
      findLiveProvisionedWithActiveModule: [],
    });
    addons = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
    topology = {
      syncNetwork: jest.fn().mockResolvedValue({ created: [], removed: [], updated: [], itemIds: [] }),
      refreshLinksOf: jest.fn().mockResolvedValue({ itemIds: [] }),
      desiredPairs: jest.fn().mockReturnValue([]),
      endpointInfos: jest.fn().mockResolvedValue(new Map()),
      stalePinWarnings: jest.fn().mockResolvedValue([]),
    };
    reconciler = {
      triggerNetwork: jest.fn(),
      trigger: jest.fn(),
      itemIdsOfNetworks: jest.fn().mockResolvedValue([ITEM_ID]),
    };
    events = mockOf([
      'networkCreated',
      'networkUpdated',
      'networkDeleted',
      'memberJoined',
      'memberLeft',
      'peeringRevoked',
    ]);
    audit = mockOf(['record']);
    secrets = new InterconnectTransitSecretsService();
    service = new InterconnectNetworksService(
      access as never,
      networks as never,
      members as never,
      links as never,
      subnets as never,
      policy as never,
      bgp as never,
      peerings as never,
      changes as never,
      summaries as never,
      ula as never,
      subscriptions as never,
      items as never,
      addons as never,
      topology as never,
      reconciler as never,
      secrets,
      events as never,
      audit as never,
    );
  });

  afterEach(() => secrets.onModuleDestroy());

  describe('networks', () => {
    it('creates a network with an allocated IPv4 overlay and an IPv6 ULA /64, audited and published', async () => {
      networks.findAllCidrs.mockResolvedValue([
        { id: 'x', userId: OTHER_USER_ID, ipv4Cidr: '10.200.0.0/24', ipv6Cidr: null },
      ]);

      const result = await service.createNetwork({ name: 'office' }, customer);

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
      members.findByNetworkId.mockResolvedValueOnce([
        member('a'),
        member('x', { kind: 'external', itemId: null, subscriptionId: null }),
      ]);

      const detail = await service.getNetwork(NETWORK_ID, customer);

      expect(detail.warnings).toEqual([
        {
          code: 'INTERCONNECT_EXTERNAL_WITHOUT_HUB',
          message: 'External members need a hub or gateway server to connect to',
        },
      ]);
    });

    it('enforces the per-customer limit, unique names and non-overlapping custom ranges', async () => {
      networks.countByUserId.mockResolvedValueOnce(10);
      await expect(service.createNetwork({ name: 'a' }, customer)).rejects.toBeInstanceOf(ConflictException);

      networks.findByUserIdAndName.mockResolvedValueOnce(network());
      await expect(service.createNetwork({ name: 'office' }, customer)).rejects.toThrow(
        'A network with this name exists already',
      );

      networks.findAllCidrs.mockResolvedValueOnce([
        { id: 'x', userId: OTHER_USER_ID, ipv4Cidr: '10.50.0.0/16', ipv6Cidr: null },
      ]);
      await expect(service.createNetwork({ name: 'b', ipv4Cidr: '10.50.3.0/24' }, customer)).rejects.toThrow(
        'The range overlaps another network',
      );
      await expect(service.createNetwork({ name: 'c', ipv4Cidr: '127.0.0.0/24' }, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('refuses changes for read-only customers (access check first)', async () => {
      access.assertCanPrepare.mockRejectedValueOnce(new ForbiddenException('Interconnect changes are not available'));
      await expect(service.createNetwork({ name: 'office' }, customer)).rejects.toBeInstanceOf(ForbiddenException);

      access.preparableNetwork.mockRejectedValueOnce(new ForbiddenException('Interconnect changes are not available'));
      await expect(service.deleteNetwork(NETWORK_ID, customer)).rejects.toBeInstanceOf(ForbiddenException);
      expect(networks.deleteById).not.toHaveBeenCalled();
    });

    it('deletes a network: peerings revoked, servers reconciled', async () => {
      peerings.findByNetworkId.mockResolvedValue([{ id: 'peering-1', status: 'active' }]);

      await service.deleteNetwork(NETWORK_ID, customer);

      expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending', 'active'], 'revoked');
      expect(links.deleteByPeeringId).toHaveBeenCalledWith('peering-1');
      expect(networks.deleteById).toHaveBeenCalledWith(NETWORK_ID);
      expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
      expect(events.networkDeleted).toHaveBeenCalled();
    });

    it('keeps networks and members another add-on uses', async () => {
      Object.assign(service, {
        usesRepository: {
          findByNetworkIds: async () => [
            {
              moduleKey: 'container-manager',
              label: 'Swarm shop',
              memberIds: ['m1'],
              ports: [
                { protocol: 'tcp', portFrom: 2377, portTo: 2377 },
                { protocol: 'udp', portFrom: 5000, portTo: 5010 },
              ],
            },
          ],
        },
      });
      members.findByIdAndNetworkId.mockResolvedValue(member('m1'));

      for (const attempt of [
        service.deleteNetwork(NETWORK_ID, customer),
        service.removeMember(NETWORK_ID, 'm1', customer),
      ]) {
        await expect(attempt).rejects.toMatchObject({
          response: { code: 'INTERCONNECT_IN_USE', usedBy: 'Swarm shop' },
        });
      }

      expect(networks.deleteById).not.toHaveBeenCalled();
      expect(members.deleteById).not.toHaveBeenCalled();
      expect((await service.getPolicy(NETWORK_ID, customer)).uses).toEqual([
        {
          module: 'container-manager',
          label: 'Swarm shop',
          memberIds: ['m1'],
          ports: ['2377/tcp', '5000-5010/udp'],
        },
      ]);
    });

    it('re-links and reconciles after a transport change', async () => {
      await service.updateNetwork(NETWORK_ID, { defaultTransport: 'vxlan' }, customer);

      expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
      expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
      expect(networks.save).toHaveBeenCalledWith(expect.objectContaining({ defaultTransport: 'vxlan' }));
    });
  });

  describe('joinable services', () => {
    it('lists services with Interconnect active in one query, with memberships (provider ref for admins only)', async () => {
      items.findLiveProvisionedWithActiveModule.mockResolvedValue([
        {
          ...item({ hostname: 'web-1', displayName: null, suspendedAt: new Date() }),
          configSnapshot: { osImage: 'ubuntu-24.04' },
          subscription: { number: 'SUB-000244', plan: { name: 'Cloud S' } },
        },
      ]);
      members.findByItemIds.mockResolvedValue([member('m1', { itemId: ITEM_ID, networkId: NETWORK_ID })]);

      const [customerView] = await service.listJoinableServices(USER_ID, customer);

      expect(items.findLiveProvisionedWithActiveModule).toHaveBeenCalledWith(USER_ID, 'interconnect');
      expect(customerView).toEqual({
        subscriptionId: SUB_ID,
        itemId: ITEM_ID,
        subscriptionNumber: 'SUB-000244',
        hostname: 'web-1',
        name: 'Cloud S',
        planName: 'Cloud S',
        osImage: 'ubuntu-24.04',
        suspended: true,
        memberships: [NETWORK_ID],
      });

      const [adminView] = await service.listJoinableServices(USER_ID, { asAdmin: true });

      expect(adminView.providerReference).toBeTruthy();
    });

    it('answers an empty list without a membership lookup', async () => {
      expect(await service.listJoinableServices(USER_ID, customer)).toEqual([]);
      expect(members.findByItemIds).not.toHaveBeenCalled();
    });
  });

  describe('members', () => {
    it('adds an own server with Interconnect active (waiting, host key from the summary) and links it', async () => {
      const result = await service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer);

      expect(result).toMatchObject({ kind: 'server', status: 'waiting', ipv4Address: '10.200.0.1', name: 'web-1' });
      expect(members.build).toHaveBeenCalledWith(expect.objectContaining({ publicKey: summary().publicKey }));
      expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
      expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
    });

    it('never adds services of other customers (tenant isolation), inactive add-ons or duplicates', async () => {
      subscriptions.findById.mockResolvedValueOnce({ id: SUB_2, userId: OTHER_USER_ID, status: 'active' });
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_2, itemId: ITEM_2 }, customer),
      ).rejects.toBeInstanceOf(NotFoundException);

      // Admins too: only the network owner's services (cross-customer meshes go through peering).
      subscriptions.findById.mockResolvedValueOnce({ id: SUB_2, userId: OTHER_USER_ID, status: 'active' });
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_2, itemId: ITEM_2 }, { asAdmin: true }),
      ).rejects.toBeInstanceOf(NotFoundException);

      addons.findActiveBySubscriptionId.mockResolvedValueOnce([]);
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toThrow('Interconnect is not enabled for this service');

      members.findByNetworkIdAndItemId.mockResolvedValueOnce(member('m1'));
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toThrow('The service is a member of this network already');
    });

    it('refuses suspended servers for customers, the member limit and a second dynamic network', async () => {
      items.findByIdAndSubscriptionId.mockResolvedValueOnce(item({ suspendedAt: new Date() }));
      access.assertMemberHostWritable.mockRejectedValueOnce(new ForbiddenException('suspended'));
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);

      members.findByNetworkId.mockResolvedValueOnce(Array.from({ length: 50 }, (_, index) => member(`m${index}`)));
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toThrow('At most 50 members per network');

      access.writableNetwork.mockResolvedValueOnce(network({ mode: 'dynamic' }));
      members.findByItemId.mockResolvedValueOnce([member('other', { networkId: 'other-network' })]);
      networks.findByIds.mockResolvedValueOnce([network({ id: 'other-network', mode: 'dynamic' })]);
      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toMatchObject({
        response: {
          message: 'A server can be in only one network with dynamic routing',
          code: 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT',
        },
        status: 409,
      });
    });

    it('limits links per member (full mesh grows quadratically)', async () => {
      topology.desiredPairs.mockReturnValueOnce(
        Array.from({ length: 65 }, (_, index) => ({ memberAId: 'new', memberBId: `p${index}` })),
      );

      await expect(
        service.addServerMember(NETWORK_ID, { subscriptionId: SUB_ID, itemId: ITEM_ID }, customer),
      ).rejects.toThrow('At most 64 links per member');
    });

    it('adds an external device by public key only, with the browser pre-shared key relayed in memory', async () => {
      const hub = member('hub', { role: 'hub' });

      members.findByNetworkId
        .mockResolvedValueOnce([hub])
        .mockResolvedValueOnce([hub, member('new', { kind: 'external', itemId: null, publicKey: KEY_X })]);
      topology.syncNetwork.mockResolvedValueOnce({
        created: [link('l1', 'hub', 'new', { pskEnabled: false })],
        removed: [],
        updated: [],
        itemIds: [],
      });

      const result = await service.addExternalMember(
        NETWORK_ID,
        { name: 'laptop', publicKey: KEY_X, pskEnabled: true, presharedKey: PSK },
        customer,
      );

      expect(result.member).toMatchObject({ kind: 'external', status: 'active', publicKey: KEY_X });
      expect(result.config.addresses).toEqual(['10.200.0.1/32']);
      expect(JSON.stringify(result)).not.toContain('PrivateKey');
      expect(links.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'l1', pskEnabled: true, pskGeneration: 1 }),
      );
      expect(secrets.psk('l1', 1, false)).toBe(PSK);
      expect(JSON.stringify([links.save.mock.calls, members.save.mock.calls, changes.create.mock.calls])).not.toContain(
        PSK,
      );
    });

    it('refuses external devices without a hub or gateway and duplicate public keys', async () => {
      await expect(service.addExternalMember(NETWORK_ID, { name: 'x', publicKey: KEY_X }, customer)).rejects.toThrow(
        'External members need a hub or gateway server in the network',
      );

      members.findByNetworkId.mockResolvedValue([member('hub', { role: 'hub', publicKey: KEY_X })]);
      await expect(service.addExternalMember(NETWORK_ID, { name: 'x', publicKey: KEY_X }, customer)).rejects.toThrow(
        'This public key is used by another member',
      );
    });

    it('removes a member (rows, policy refs, peerings of the gateway) and reconciles all servers', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
      members.findById.mockResolvedValue(member('m1', { role: 'gateway' }));
      members.findByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' })]);
      peerings.findByNetworkId.mockResolvedValue([
        { id: 'p1', networkAId: NETWORK_ID, networkBId: 'nb', gatewayAMemberId: 'm1' },
      ]);

      await service.removeMember(NETWORK_ID, 'm1', customer);

      expect(peerings.transitionStatus).toHaveBeenCalledWith('p1', ['pending', 'active'], 'revoked');
      expect(policy.deleteByRef).toHaveBeenCalledWith(NETWORK_ID, 'm1');
      expect(members.deleteById).toHaveBeenCalledWith('m1');
      expect(events.memberLeft).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ memberId: 'm1' }));
      expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
    });

    it('refuses removing the last hub while external devices depend on it', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('hub', { role: 'hub' }));
      members.findByNetworkId.mockResolvedValue([
        member('hub', { role: 'hub' }),
        member('x', { kind: 'external', itemId: null }),
      ]);

      await expect(service.removeMember(NETWORK_ID, 'hub', customer)).rejects.toThrow(
        'Remove the external members first',
      );
    });

    it('refuses customer changes of a suspended member', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('m1'));
      access.assertMemberHostWritable.mockRejectedValueOnce(new ForbiddenException('suspended'));

      await expect(service.updateMember(NETWORK_ID, 'm1', { role: 'hub' }, customer)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(members.save).not.toHaveBeenCalled();
    });

    it('leaves every network on deactivation and returns the other servers to reconcile', async () => {
      members.findByItemId.mockResolvedValue([member('m1')]);
      reconciler.itemIdsOfNetworks.mockResolvedValue([ITEM_ID, ITEM_2]);

      expect(await service.leaveAllNetworks(ITEM_ID, 'deactivation')).toEqual([ITEM_2]);
      expect(members.deleteById).toHaveBeenCalledWith('m1');
      expect(topology.syncNetwork).toHaveBeenCalledWith(NETWORK_ID);
    });
  });

  describe('links, subnets, policy, routing', () => {
    it('rotates pre-shared keys: external ends need the browser key, nothing is stored', async () => {
      links.findById.mockResolvedValue(link('l1', 'hub', 'x', { pskEnabled: true, pskGeneration: 1, pskAppliedA: 1 }));
      members.findByIds.mockResolvedValue([
        member('hub', { role: 'hub' }),
        member('x', { kind: 'external', itemId: null }),
      ]);

      await expect(service.rotatePsk(NETWORK_ID, 'l1', {}, customer)).rejects.toThrow('presharedKey is required');

      const result = await service.rotatePsk(NETWORK_ID, 'l1', { presharedKey: PSK }, customer);

      expect(result.pskEnabled).toBe(true);
      expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ pskGeneration: 2 }));
      expect(links.markPskApplied).toHaveBeenCalledWith('l1', 'b', 2);
      expect(secrets.psk('l1', 2, false)).toBe(PSK);
      expect(JSON.stringify(links.save.mock.calls)).not.toContain(PSK);
    });

    it('pins transport and underlay of links (private only when both servers share a private network)', async () => {
      links.findById.mockResolvedValue(link('l1', 'a', 'b'));
      members.findByIds.mockResolvedValue([member('a'), member('b', { itemId: ITEM_2 })]);

      await service.updateLink(NETWORK_ID, 'l1', { transport: 'gre' }, customer);
      expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ transport: 'gre', transportPinned: true }));

      // A keyed link that changes its transport is rebuilt: new pre-shared key generation for both ends.
      links.findById.mockResolvedValue(link('l1', 'a', 'b', { pskEnabled: true, pskGeneration: 2, pskAppliedA: 2 }));
      await service.updateLink(NETWORK_ID, 'l1', { transport: 'vxlan' }, customer);
      expect(links.save).toHaveBeenLastCalledWith(expect.objectContaining({ transport: 'vxlan', pskGeneration: 3 }));

      links.findById.mockResolvedValue(link('l1', 'a', 'b', { pskEnabled: true, pskGeneration: 2 }));
      await service.updateLink(NETWORK_ID, 'l1', { transport: 'wireguard' }, customer);
      expect(links.save).toHaveBeenLastCalledWith(expect.objectContaining({ pskGeneration: 2 }));

      links.findById.mockResolvedValue(link('l1', 'a', 'b'));
      await expect(service.updateLink(NETWORK_ID, 'l1', { underlay: 'private' }, customer)).rejects.toThrow(
        'The two servers share no private network',
      );

      links.findById.mockResolvedValue(link('l1', 'a', 'x'));
      members.findByIds.mockResolvedValue([member('a'), member('x', { kind: 'external', itemId: null })]);
      await expect(service.updateLink(NETWORK_ID, 'l1', { transport: 'vxlan' }, customer)).rejects.toThrow(
        'External devices and peerings use WireGuard',
      );
    });

    describe('endpoint pins', () => {
      const infoA = {
        kind: 'server' as const,
        publicIpv4: '203.0.113.10',
        publicIpv6: '2001:db8:1::1',
        privateNetworks: [{ address: '10.0.0.2', cidr: '10.0.0.0/16', interface: 'enp7s0' }],
      };
      const infoB = {
        kind: 'server' as const,
        publicIpv4: '203.0.113.20',
        publicIpv6: null,
        privateNetworks: [{ address: '10.0.0.3', cidr: '10.0.0.0/16', interface: 'enp7s0' }],
      };

      beforeEach(() => {
        members.findByIds.mockResolvedValue([member('a'), member('b', { itemId: ITEM_2 })]);
        topology.endpointInfos.mockResolvedValue(
          new Map<string, unknown>([
            ['a', infoA],
            ['b', infoB],
          ]),
        );
      });

      it('pins an end, picks the other end in the same private network and rebuilds the link', async () => {
        links.findById.mockResolvedValue(
          link('l1', 'a', 'b', { underlayPinned: true, pskEnabled: true, pskGeneration: 2, pskAppliedA: 2 }),
        );

        await service.updateLink(NETWORK_ID, 'l1', { endpointA: '10.0.0.2' }, customer);

        expect(links.save).toHaveBeenLastCalledWith(
          expect.objectContaining({
            endpointPinA: '10.0.0.2',
            endpointPinB: null,
            underlay: 'private',
            underlayPinned: false,
            endpointA: '10.0.0.2',
            endpointB: '10.0.0.3',
            pskGeneration: 3,
          }),
        );
        expect(topology.refreshLinksOf).toHaveBeenCalledWith(['a']);
        expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);

        // '' and null choose automatically again.
        links.findById.mockResolvedValue(link('l1', 'a', 'b', { endpointPinA: '10.0.0.2', endpointPinB: '10.0.0.3' }));
        await service.updateLink(NETWORK_ID, 'l1', { endpointA: '', endpointB: null }, customer);
        expect(links.save).toHaveBeenLastCalledWith(
          expect.objectContaining({ endpointPinA: null, endpointPinB: null }),
        );
      });

      it('refuses addresses not detected on the server and unreachable combinations', async () => {
        links.findById.mockResolvedValue(link('l1', 'a', 'b'));

        await expect(service.updateLink(NETWORK_ID, 'l1', { endpointA: '10.9.9.9' }, customer)).rejects.toMatchObject({
          status: 400,
          response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_INVALID' }),
        });
        // Different families.
        await expect(
          service.updateLink(NETWORK_ID, 'l1', { endpointA: '2001:db8:1::1', endpointB: '203.0.113.20' }, customer),
        ).rejects.toMatchObject({
          status: 409,
          response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_UNREACHABLE' }),
        });
        // b has no public IPv6 address.
        await expect(
          service.updateLink(NETWORK_ID, 'l1', { endpointA: '2001:db8:1::1' }, customer),
        ).rejects.toMatchObject({ status: 409 });
        expect(links.save).not.toHaveBeenCalled();
      });

      it('refuses pins for external devices', async () => {
        links.findById.mockResolvedValue(link('l1', 'a', 'x'));
        members.findByIds.mockResolvedValue([member('a'), member('x', { kind: 'external', itemId: null })]);
        topology.endpointInfos.mockResolvedValue(
          new Map<string, unknown>([
            ['a', infoA],
            ['x', { kind: 'external', endpointHost: null }],
          ]),
        );

        await expect(
          service.updateLink(NETWORK_ID, 'l1', { endpointB: '203.0.113.20' }, customer),
        ).rejects.toMatchObject({
          status: 400,
          response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_INVALID' }),
        });
        await expect(
          service.updateLink(NETWORK_ID, 'l1', { endpointA: '203.0.113.10' }, customer),
        ).resolves.toMatchObject({ endpointPinA: '203.0.113.10', endpointA: '203.0.113.10' });
      });

      it('lists candidates per end (none for external devices and the other end of a peering link)', async () => {
        links.findById.mockResolvedValue(link('l1', 'a', 'b'));

        const result = await service.listEndpointCandidates(NETWORK_ID, 'l1', customer);

        expect(result.a).toEqual([
          { address: '203.0.113.10', family: 'ipv4', kind: 'public', interface: null, cidr: null },
          { address: '2001:db8:1::1', family: 'ipv6', kind: 'public', interface: null, cidr: null },
          { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
        ]);
        expect(result.b.map((candidate) => candidate.address)).toEqual(['203.0.113.20', '10.0.0.3']);

        const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';

        links.findById.mockResolvedValue(link('pl', 'a', 'b', { peeringId: 'peering-1' }));
        members.findByIds.mockResolvedValue([member('a'), member('b', { networkId: NETWORK_B, itemId: ITEM_2 })]);

        const peering = await service.listEndpointCandidates(NETWORK_ID, 'pl', customer);

        expect(peering.b).toEqual([]);
        expect(peering.a).toHaveLength(3);
        expect(topology.endpointInfos).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'a' })]);
        expect(
          (await service.listEndpointCandidates(NETWORK_ID, 'pl', { asAdmin: true, actorUserId: 'admin' })).b,
        ).toHaveLength(2);
      });

      it('lets the managing side of a peering link pin its own end only', async () => {
        const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';

        links.findById.mockResolvedValue(link('pl', 'a', 'b', { peeringId: 'peering-1' }));
        members.findByIds.mockResolvedValue([member('a'), member('b', { networkId: NETWORK_B, itemId: ITEM_2 })]);

        await expect(service.updateLink(NETWORK_ID, 'pl', { endpointB: '10.0.0.3' }, customer)).rejects.toMatchObject({
          status: 403,
          response: expect.objectContaining({ code: 'INTERCONNECT_PEERING_LINK_READ_ONLY' }),
        });
        await expect(
          service.updateLink(NETWORK_ID, 'pl', { endpointA: '203.0.113.10' }, customer),
        ).resolves.toMatchObject({ id: 'pl' });
        expect(links.save).toHaveBeenLastCalledWith(
          expect.objectContaining({ endpointPinA: '203.0.113.10', endpointB: '203.0.113.20' }),
        );
      });

      it('reports stale pins on the network detail', async () => {
        topology.stalePinWarnings.mockResolvedValue([
          { code: 'INTERCONNECT_ENDPOINT_PIN_STALE', params: { linkId: 'l1', address: '10.0.0.9' }, message: 'x' },
        ]);

        expect((await service.getNetwork(NETWORK_ID, customer)).warnings).toEqual([
          expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_PIN_STALE' }),
        ]);
      });
    });

    it('announces subnets from gateways only, detected ones must be on the host', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('m1'));
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.168.10.0/24' }, customer),
      ).rejects.toThrow('Only gateway servers and external devices announce subnets');

      members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '10.200.0.0/25' }, customer),
      ).rejects.toThrow('overlaps the network range');
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.168.10.0/24', source: 'detected' }, customer),
      ).rejects.toThrow('The subnet was not detected on this server');

      const created = await service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.168.10.0/24' }, customer);

      expect(created).toMatchObject({ cidr: '192.168.10.0/24', metric: 100, source: 'manual' });
      expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
    });

    it('refuses subnets overlapping the gateway underlay (self-lockout guard), public ones stay allowed', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));
      summaries.findByItemId.mockResolvedValue(summary({ primaryNetworks: ['198.51.100.0/24'] }));

      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '203.0.113.0/24' }, customer),
      ).rejects.toThrow('overlaps the underlay of the gateway (203.0.113.10/32)');
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '198.51.100.128/25' }, customer),
      ).rejects.toThrow('overlaps the underlay of the gateway (198.51.100.0/24)');
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'm1', cidr: '192.0.2.0/24' }, customer),
      ).resolves.toMatchObject({ cidr: '192.0.2.0/24' });
    });

    it('lets external devices announce subnets that overlap no server network', async () => {
      const device = member('x', { kind: 'external', itemId: null, subscriptionId: null });

      members.findByIdAndNetworkId.mockResolvedValue(device);
      members.findByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' }), device]);
      links.findByMemberIds.mockResolvedValue([link('l1', 'm1', 'x', { endpointA: '203.0.113.10', endpointB: null })]);
      summaries.findByItemId.mockResolvedValue(
        summary({
          privateNetworks: [
            { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.2', family: 'ipv4', providerMatch: true },
          ],
        }),
      );

      for (const cidr of ['10.0.5.0/24', '203.0.113.0/24']) {
        await expect(service.createSubnet(NETWORK_ID, { memberId: 'x', cidr }, customer)).rejects.toMatchObject({
          status: 409,
          response: expect.objectContaining({ code: 'INTERCONNECT_ADDRESS_CONFLICT' }),
        });
      }

      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'x', cidr: '10.201.0.0/24', source: 'detected' }, customer),
      ).rejects.toThrow('The subnet was not detected on this server');
      await expect(
        service.createSubnet(NETWORK_ID, { memberId: 'x', cidr: '10.201.0.0/24' }, customer),
      ).resolves.toMatchObject({ cidr: '10.201.0.0/24', memberId: 'x' });
      expect(reconciler.triggerNetwork).toHaveBeenCalledWith(NETWORK_ID);
    });

    it('shows the subnet problems of the servers in the network, only for its own subnets', async () => {
      const warning = (subnetId: string) => ({
        code: 'INTERCONNECT_SUBNET_UNREACHABLE',
        params: { subnetId, cidr: '10.201.0.0/24' },
        message: 'x',
      });

      members.findByNetworkId.mockResolvedValue([member('m1', { role: 'gateway' })]);
      subnets.findByNetworkId.mockResolvedValue([
        { id: 'sub-1', networkId: NETWORK_ID, memberId: 'm1', cidr: '10.201.0.0/24' },
      ]);
      summaries.findByItemId.mockResolvedValue(summary({ hostWarnings: [warning('sub-1'), warning('gone')] as never }));

      const detail = await service.getNetwork(NETWORK_ID, customer);

      expect(detail.warnings).toEqual([warning('sub-1')]);
    });

    it('keeps peering links read-only for the accepting side and hides the other end', async () => {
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
      members.findByIds.mockResolvedValue([
        member('gw-a', { role: 'gateway' }),
        member('gw-b', { networkId: NETWORK_B, role: 'gateway', itemId: ITEM_2 }),
      ]);

      for (const call of [
        () => service.updateLink(NETWORK_B, 'pl', { pskEnabled: false }, { userId: OTHER_USER_ID }),
        () => service.rotatePsk(NETWORK_B, 'pl', {}, { userId: OTHER_USER_ID }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'INTERCONNECT_PEERING_LINK_READ_ONLY' }),
        });
      }

      expect(links.save).not.toHaveBeenCalled();

      // Administrators may.
      await expect(
        service.updateLink(NETWORK_B, 'pl', { pskEnabled: false }, { asAdmin: true, actorUserId: 'admin' }),
      ).resolves.toMatchObject({ id: 'pl', memberAId: 'gw-a' });

      // The accepting side sees its own end only.
      members.findByNetworkId.mockResolvedValue([member('gw-b', { networkId: NETWORK_B, role: 'gateway' })]);
      links.findByMemberIds.mockResolvedValue([peeringLink]);

      const [dto] = await service.listLinks(NETWORK_B, { userId: OTHER_USER_ID });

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

    it('replaces the ordered policy (members / subnets of the network only)', async () => {
      members.findByNetworkId.mockResolvedValue([member('aaaaaaaa-1111-4111-8111-111111111111')]);

      await expect(
        service.replacePolicy(
          NETWORK_ID,
          { rules: [{ action: 'allow', sourceKind: 'member', sourceRef: 'bbbbbbbb-1111-4111-8111-111111111111' }] },
          customer,
        ),
      ).rejects.toThrow('Source member is not part of the network');

      await service.replacePolicy(
        NETWORK_ID,
        {
          defaultPolicy: 'deny',
          rules: [
            {
              action: 'allow',
              protocol: 'tcp',
              port: '443',
              sourceKind: 'member',
              sourceRef: 'aaaaaaaa-1111-4111-8111-111111111111',
            },
          ],
        },
        customer,
      );

      expect(policy.replaceForNetwork).toHaveBeenCalledWith(NETWORK_ID, [
        expect.objectContaining({ action: 'allow', protocol: 'tcp', portFrom: 443, portTo: 443, sourceKind: 'member' }),
      ]);
      expect(networks.save).toHaveBeenCalledWith(expect.objectContaining({ defaultPolicy: 'deny' }));
    });

    it('switches to dynamic routing with a private ASN, refused when disabled or on foreign FRR', async () => {
      members.findByNetworkId.mockResolvedValue([member('m1')]);
      access.writableNetwork.mockResolvedValueOnce(network());

      const routing = await service.updateRouting(NETWORK_ID, { mode: 'dynamic', bfd: true }, customer);

      expect(networks.save).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'dynamic', asn: 4_200_000_000, bfd: true }),
      );
      expect(routing.dynamicRoutingEnabled).toBe(true);

      access.writableNetwork.mockResolvedValueOnce(network());
      summaries.findByItemIds.mockResolvedValueOnce([summary({ frrForeign: true })]);
      await expect(service.updateRouting(NETWORK_ID, { mode: 'dynamic' }, customer)).rejects.toThrow(
        'FRR configuration that Decabill did not write',
      );

      process.env['BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED'] = 'false';
      access.writableNetwork.mockResolvedValueOnce(network());

      try {
        await expect(service.updateRouting(NETWORK_ID, { mode: 'dynamic' }, customer)).rejects.toThrow(
          'Dynamic routing is not available',
        );
      } finally {
        delete process.env['BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED'];
      }
    });

    it('keeps BGP passwords transit only (flag stored, value in memory)', async () => {
      members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));

      const peer = await service.createBgpPeer(
        NETWORK_ID,
        { memberId: 'm1', peerAddress: '192.0.2.1', peerAsn: 65001, password: 's3cret' },
        customer,
      );

      expect(peer).toMatchObject({ passwordSet: true, peerAsn: 65001 });
      expect(JSON.stringify(peer)).not.toContain('s3cret');
      expect(JSON.stringify(bgp.save.mock.calls)).not.toContain('s3cret');
      expect(secrets.bgpPassword(peer.id)).toBe('s3cret');
      expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);

      members.findByIdAndNetworkId.mockResolvedValue(member('m2', { role: 'member', publicKey: KEY_B }));
      await expect(
        service.createBgpPeer(NETWORK_ID, { memberId: 'm2', peerAddress: '192.0.2.2', peerAsn: 65001 }, customer),
      ).rejects.toThrow('BGP neighbors belong to gateway servers');
    });
  });
});
