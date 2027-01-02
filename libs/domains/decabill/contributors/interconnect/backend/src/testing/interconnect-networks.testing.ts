/// <reference types="jest" />
import { SUBSCRIPTIONS, SERVICES, SUBSCRIPTION_ADDONS } from '@forepath/decabill/backend/util-contributor-host';

import { InterconnectBgpPeersRepository } from '../repositories/interconnect-bgp-peers.repository';
import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from '../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { InterconnectUlaRepository } from '../repositories/interconnect-ula.repository';
import { InterconnectAccessService } from '../services/interconnect-access.service';
import { InterconnectAuditService } from '../services/interconnect-audit.service';
import { InterconnectEventsService } from '../services/interconnect-events.service';
import { InterconnectTopologyService } from '../services/links/interconnect-topology.service';
import { InterconnectUnderlayService } from '../services/links/interconnect-underlay.service';
import { InterconnectQueueService } from '../services/reconcile/interconnect-queue.service';
import { InterconnectTransitSecretsService } from '../services/reconcile/interconnect-transit-secrets.service';

import {
  type SpecMocks,
  mockOf,
  network,
  NETWORK_ID,
  member,
  summary,
  SUB_ID,
  USER_ID,
  item,
  interconnectRow,
  ITEM_ID,
} from './interconnect-rows.testing';
import { createInterconnectServices, type InterconnectTestServices } from './interconnect-services.testing';

/** What a test works with: the services, and everything around them as mocks. */
export interface NetworksWorld {
  access: SpecMocks;
  networks: SpecMocks;
  members: SpecMocks;
  links: SpecMocks;
  subnets: SpecMocks;
  policy: SpecMocks;
  bgp: SpecMocks;
  peerings: SpecMocks;
  changes: SpecMocks;
  summaries: SpecMocks;
  ula: SpecMocks;
  subscriptions: SpecMocks;
  items: SpecMocks;
  addons: SpecMocks;
  topology: SpecMocks;
  reconciler: SpecMocks;
  events: SpecMocks;
  audit: SpecMocks;
  secrets: InterconnectTransitSecretsService;
  uses: SpecMocks;
  services: InterconnectTestServices;
}

/** Everything about networks with stored rows that only exist in memory. */
export async function createNetworksWorld(): Promise<NetworksWorld> {
  const access: SpecMocks = mockOf(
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
  const networks: SpecMocks = mockOf(
    [
      'countByUserId',
      'findByUserIdAndName',
      'listCidrs',
      'save',
      'findById',
      'listByIds',
      'listByUserId',
      'listUsedAsns',
      'deleteById',
      'listPage',
    ],
    {
      countByUserId: 0,
      listCidrs: [],
      listByIds: [network()],
      listByUserId: [network()],
      listUsedAsns: [],
      findById: network(),
    },
  );

  networks['build'] = jest.fn((params) => network({ ...params, id: NETWORK_ID }));
  networks.save.mockImplementation(async (entity) => entity);
  const members: SpecMocks = mockOf(
    [
      'listByNetworkId',
      'listByNetworkIds',
      'findByNetworkIdAndItemId',
      'listByItemId',
      'findByIdAndNetworkId',
      'findById',
      'listByIds',
      'listByItemIds',
      'save',
      'deleteById',
    ],
    { listByNetworkId: [], listByNetworkIds: [], listByItemId: [], listByIds: [], listByItemIds: [] },
  );

  members['build'] = jest.fn((params) => member('new', params));
  members.save.mockImplementation(async (entity) => entity);
  const links: SpecMocks = mockOf(
    [
      'listByNetworkId',
      'listByNetworkIds',
      'listByMemberIds',
      'findById',
      'save',
      'markPskApplied',
      'deleteByPeeringId',
    ],
    {
      listByNetworkId: [],
      listByNetworkIds: [],
      listByMemberIds: [],
    },
  );

  links.save.mockImplementation(async (entity) => entity);
  const subnets: SpecMocks = mockOf(
    [
      'listByNetworkId',
      'listByNetworkIds',
      'listByMemberId',
      'countByMemberId',
      'findByIdAndNetworkId',
      'save',
      'deleteById',
    ],
    {
      listByNetworkId: [],
      listByMemberId: [],
      countByMemberId: 0,
    },
  );

  subnets['build'] = jest.fn((params) => ({ id: 'subnet-1', createdAt: new Date(), ...params }));
  subnets.save.mockImplementation(async (entity) => entity);
  const policy: SpecMocks = mockOf(['listByNetworkId', 'replaceForNetwork', 'deleteByRef'], { listByNetworkId: [] });
  const bgp: SpecMocks = mockOf(['listByNetworkId', 'countByMemberId', 'save', 'findByIdAndNetworkId', 'deleteById'], {
    listByNetworkId: [],
    countByMemberId: 0,
  });

  bgp['build'] = jest.fn((params) => ({ id: 'eeeeeeee-0000-4000-8000-000000000001', ...params }));
  bgp.save.mockImplementation(async (entity) => entity);
  const peerings: SpecMocks = mockOf(['listByNetworkId', 'transitionStatus'], {
    listByNetworkId: [],
    transitionStatus: true,
  });
  const changes: SpecMocks = mockOf(['create', 'listRecentByNetworkId'], { listRecentByNetworkId: [] });
  const summaries: SpecMocks = mockOf(['findByItemId', 'listByItemIds'], {
    findByItemId: summary(),
    listByItemIds: [],
  });
  const ula: SpecMocks = mockOf(['ensurePrefix'], { ensurePrefix: 'fd12:3456:789a::/48' });
  const subscriptions: SpecMocks = mockOf(['findById'], {
    findById: { id: SUB_ID, userId: USER_ID, status: 'active' },
  });
  const items: SpecMocks = mockOf(['findByIdAndSubscriptionId', 'findLiveProvisionedWithActiveModule'], {
    findByIdAndSubscriptionId: item(),
    findLiveProvisionedWithActiveModule: [],
  });
  const addons: SpecMocks = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
  const topology = {
    syncNetwork: jest.fn().mockResolvedValue({ created: [], removed: [], updated: [], itemIds: [] }),
    refreshLinksOf: jest.fn().mockResolvedValue({ itemIds: [] }),
    desiredPairs: jest.fn().mockReturnValue([]),
    endpointInfos: jest.fn().mockResolvedValue(new Map()),
    stalePinWarnings: jest.fn().mockResolvedValue([]),
  };
  const reconciler: SpecMocks = {
    triggerNetwork: jest.fn(),
    trigger: jest.fn(),
    itemIdsOfNetworks: jest.fn().mockResolvedValue([ITEM_ID]),
  };
  const events: SpecMocks = mockOf([
    'networkCreated',
    'networkUpdated',
    'networkDeleted',
    'memberJoined',
    'memberLeft',
    'peeringRevoked',
  ]);
  const audit: SpecMocks = mockOf(['record']);
  const secrets = new InterconnectTransitSecretsService();
  const uses = mockOf(['listByNetworkIds'], { listByNetworkIds: [] });
  const services = await createInterconnectServices([
    [InterconnectAccessService, access],
    [InterconnectNetworksRepository, networks],
    [InterconnectMembersRepository, members],
    [InterconnectLinksRepository, links],
    [InterconnectSubnetsRepository, subnets],
    [InterconnectPolicyRulesRepository, policy],
    [InterconnectBgpPeersRepository, bgp],
    [InterconnectPeeringsRepository, peerings],
    [InterconnectChangesRepository, changes],
    [InterconnectSummariesRepository, summaries],
    [InterconnectUlaRepository, ula],
    [SUBSCRIPTIONS, subscriptions],
    [SERVICES, items],
    [SUBSCRIPTION_ADDONS, addons],
    [InterconnectEventsService, events],
    [InterconnectAuditService, audit],
    [InterconnectTransitSecretsService, secrets],
    [InterconnectQueueService, reconciler],
    [InterconnectNetworkUsesRepository, uses],
    [InterconnectTopologyService, topology],
    [InterconnectUnderlayService, topology],
  ]);

  return {
    access,
    networks,
    members,
    links,
    subnets,
    policy,
    bgp,
    peerings,
    changes,
    summaries,
    ula,
    subscriptions,
    items,
    addons,
    topology,
    reconciler,
    events,
    audit,
    secrets,
    uses,
    services,
  };
}
