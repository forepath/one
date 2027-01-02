import { NETWORK_MANAGER_API } from '@decabill/network-manager-api';
import {
  SUBSCRIPTIONS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  ADDON_READINESS,
  NOTICES,
} from '@forepath/decabill/backend/util-contributor-host';

import { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
/// <reference types="jest" />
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
import { InterconnectEventsService } from '../services/interconnect-events.service';
import { InterconnectTopologyService } from '../services/links/interconnect-topology.service';
import { InterconnectHostService } from '../services/reconcile/interconnect-host.service';
import { InterconnectTransitSecretsService } from '../services/reconcile/interconnect-transit-secrets.service';

import {
  member,
  ITEM_2,
  SUB_2,
  KEY_B,
  type SpecMocks,
  mockOf,
  network,
  link,
  summary,
  SUB_ID,
  USER_ID,
  item,
  interconnectRow,
} from './interconnect-rows.testing';
import { createInterconnectServices, type InterconnectTestServices } from './interconnect-services.testing';

export const LINK_ID = 'dddddddd-0000-4000-8000-000000000001';

export function hostState(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    interfaces: [],
    routes: [],
    primaryInterface: 'eth0',
    dockerDetected: false,
    activeBackend: 'ufw',
    defaultBackend: 'ufw',
    privateNetworks: [],
    primaryNetworks: [],
    hostWarnings: [],
    ...overrides,
  };
}

const local = member('m1', { status: 'waiting', syncStatus: 'pending' });
const peer = member('m2', { itemId: ITEM_2, subscriptionId: SUB_2, ipv4Address: '10.200.0.2', publicKey: KEY_B });

/** What a test works with: the services, and everything around them as mocks. */
export interface ReconcileWorld {
  networks: SpecMocks;
  members: SpecMocks;
  links: SpecMocks;
  subnets: SpecMocks;
  policy: SpecMocks;
  bgp: SpecMocks;
  peerings: SpecMocks;
  changes: SpecMocks;
  summaries: SpecMocks;
  subscriptions: SpecMocks;
  items: SpecMocks;
  addons: SpecMocks;
  nm: SpecMocks;
  guards: SpecMocks;
  host: SpecMocks;
  topology: SpecMocks;
  events: SpecMocks;
  secrets: InterconnectTransitSecretsService;
  local: InterconnectMemberEntity;
  peer: InterconnectMemberEntity;
  notify: jest.Mock & { resolve: jest.Mock };
  sink: SpecMocks;
  services: InterconnectTestServices;
}

/** A server with one link, its add-on Network and the stored rows, which only exist in memory. */
export async function createReconcileWorld(): Promise<ReconcileWorld> {
  const networks: SpecMocks = mockOf(['listByIds'], { listByIds: [network()] });
  const members: SpecMocks = mockOf(
    [
      'listByItemId',
      'listByNetworkIds',
      'listByIds',
      'findById',
      'transitionStatus',
      'updateState',
      'listDistinctItemIds',
    ],
    { listByItemId: [local], listByNetworkIds: [local, peer], listByIds: [], transitionStatus: true },
  );
  const links: SpecMocks = mockOf(['listByNetworkIds', 'listByMemberIds', 'markPskApplied', 'bumpPskGeneration'], {
    listByNetworkIds: [link(LINK_ID, 'm1', 'm2')],
    listByMemberIds: [link(LINK_ID, 'm1', 'm2')],
  });
  const subnets: SpecMocks = mockOf(['listByNetworkIds'], { listByNetworkIds: [] });
  const policy: SpecMocks = mockOf(['listByNetworkIds'], { listByNetworkIds: [] });
  const bgp: SpecMocks = mockOf(['listByMemberIds'], { listByMemberIds: [] });
  const peerings: SpecMocks = mockOf(['listActiveByNetworkIds'], { listActiveByNetworkIds: [] });
  const changes: SpecMocks = mockOf(['create', 'transitionStatus'], { create: { id: 'change-1' } });
  const summaries: SpecMocks = mockOf(['findByItemId', 'upsert', 'listWithoutTooling', 'listItems', 'deleteByItemId'], {
    findByItemId: summary(),
    listWithoutTooling: [],
    listItems: [],
  });
  const subscriptions: SpecMocks = mockOf(['findById'], {
    findById: { id: SUB_ID, userId: USER_ID, status: 'active' },
  });
  const items: SpecMocks = mockOf(['findByIdAndSubscriptionId'], { findByIdAndSubscriptionId: item() });
  const addons: SpecMocks = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
  const nm: SpecMocks = mockOf(['detect', 'listOwned', 'applyOwnedChange'], {
    detect: hostState(),
    listOwned: { rules: [], entries: [] },
    applyOwnedChange: { status: 'applied', changeId: 'nm-1' },
  });
  const guards: SpecMocks = mockOf(['readinessOf', 'whenReady'], { readinessOf: 'ready', whenReady: 'ready' });
  const host: SpecMocks = {
    installFrr: jest.fn(),
    startTooling: jest.fn().mockReturnValue(true),
    toolingFailure: jest.fn().mockReturnValue(null),
    isToolingBusy: jest.fn().mockReturnValue(false),
  };
  const topology: SpecMocks = mockOf(['refreshLinksOf'], { refreshLinksOf: { itemIds: [] } });
  const events: SpecMocks = { memberJoined: jest.fn(), memberFailed: jest.fn() };
  const uses = mockOf(['listByNetworkIds'], { listByNetworkIds: [] });
  const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  const sink = { forModule: jest.fn().mockReturnValue(notify) };
  const secrets = new InterconnectTransitSecretsService();
  const services = await createInterconnectServices([
    [InterconnectNetworksRepository, networks],
    [InterconnectMembersRepository, members],
    [InterconnectLinksRepository, links],
    [InterconnectSubnetsRepository, subnets],
    [InterconnectPolicyRulesRepository, policy],
    [InterconnectBgpPeersRepository, bgp],
    [InterconnectPeeringsRepository, peerings],
    [InterconnectChangesRepository, changes],
    [InterconnectSummariesRepository, summaries],
    [SUBSCRIPTIONS, subscriptions],
    [SERVICES, items],
    [SUBSCRIPTION_ADDONS, addons],
    [NETWORK_MANAGER_API, nm],
    [ADDON_READINESS, guards],
    [InterconnectHostService, host],
    [InterconnectEventsService, events],
    [InterconnectTransitSecretsService, secrets],
    [InterconnectTopologyService, topology],
    [NOTICES, sink],
    [InterconnectNetworkUsesRepository, uses],
  ]);

  services.queue.setReconcile(async (itemId) => await services.reconciler.reconcileItem(itemId));
  jest.spyOn(services.queue, 'trigger').mockImplementation(() => undefined);

  return {
    networks,
    members,
    links,
    subnets,
    policy,
    bgp,
    peerings,
    changes,
    summaries,
    subscriptions,
    items,
    addons,
    nm,
    guards,
    host,
    topology,
    events,
    secrets,
    local,
    peer,
    notify,
    sink,
    services,
  };
}
