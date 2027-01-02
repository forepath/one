/// <reference types="jest" />
import {
  SUBSCRIPTIONS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  METRIC_SAMPLES,
  NOTICES,
  NODE_EXECUTION,
} from '@forepath/decabill/backend/util-contributor-host';

import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { InterconnectEventsService } from '../services/interconnect-events.service';
import { InterconnectPeeringEndService } from '../services/peerings/interconnect-peering-end.service';
import { InterconnectHostService } from '../services/reconcile/interconnect-host.service';
import { InterconnectQueueService } from '../services/reconcile/interconnect-queue.service';
import { InterconnectToolingService } from '../services/reconcile/interconnect-tooling.service';

import {
  KEY_A,
  KEY_B,
  type SpecMocks,
  mockOf,
  member,
  ITEM_ID,
  link,
  network,
  summary,
  SUB_ID,
  USER_ID,
  item,
  interconnectRow,
} from './interconnect-rows.testing';
import { createInterconnectServices, type InterconnectTestServices } from './interconnect-services.testing';

export function detect(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);

  return {
    toolingInstalled: true,
    configured: true,
    wireguardTools: true,
    wireguardAvailable: true,
    publicKey: KEY_A,
    wireguard: [
      {
        interface: 'dic-0a1b2c3d',
        publicKey: KEY_A,
        listenPort: 51820,
        peers: [
          {
            publicKey: KEY_B,
            endpoint: null,
            allowedIps: [],
            latestHandshake: now - 10,
            rxBytes: 1000,
            txBytes: 2000,
            keepalive: 25,
          },
        ],
      },
    ],
    links: [
      {
        name: 'dic-0a1b2c3d',
        kind: 'wireguard',
        state: 'UNKNOWN',
        up: true,
        mtu: 1420,
        local: null,
        remote: null,
        vni: null,
        port: null,
        key: null,
        rxBytes: 1000,
        txBytes: 2000,
      },
    ],
    policy: { loaded: true, ruleCount: 3 },
    frr: {
      installed: false,
      active: false,
      managed: false,
      foreign: false,
      ospfNeighbors: [],
      bgpPeers: [],
      bfdPeers: [],
    },
    ...overrides,
  };
}

/** What a test works with: the services, and everything around them as mocks. */
export interface CollectWorld {
  members: SpecMocks;
  links: SpecMocks;
  networks: SpecMocks;
  changes: SpecMocks;
  summaries: SpecMocks;
  subscriptions: SpecMocks;
  items: SpecMocks;
  addons: SpecMocks;
  samples: SpecMocks;
  host: SpecMocks;
  reconciler: SpecMocks;
  peerings: SpecMocks;
  events: SpecMocks;
  notify: jest.Mock & { resolve: jest.Mock };
  sink: SpecMocks;
  services: InterconnectTestServices;
}

/** A server with one link and its measured state, which only exist in memory. */
export async function createCollectWorld(): Promise<CollectWorld> {
  const members: SpecMocks = mockOf(['listByItemId', 'listByIds', 'listDistinctItemIds'], {
    listByItemId: [member('m1')],
    listByIds: [member('m1'), member('m2', { itemId: 'other', publicKey: KEY_B })],
    listDistinctItemIds: [ITEM_ID],
  });
  const links: SpecMocks = mockOf(['listByMemberIds', 'updateHealth'], {
    listByMemberIds: [link('l1', 'm1', 'm2')],
    updateHealth: 'down',
  });
  const networks: SpecMocks = mockOf(['listByIds'], { listByIds: [network()] });
  const changes: SpecMocks = mockOf(['deleteFinishedOlderThan']);
  const summaries: SpecMocks = mockOf(['findByItemId', 'upsert'], { findByItemId: summary() });
  const subscriptions: SpecMocks = mockOf(['findById'], { findById: { id: SUB_ID, userId: USER_ID } });
  const items: SpecMocks = mockOf(['findByIdAndSubscriptionId'], { findByIdAndSubscriptionId: item() });
  const addons: SpecMocks = mockOf(['findActiveBySubscriptionId'], { findActiveBySubscriptionId: [interconnectRow()] });
  const samples: SpecMocks = mockOf(['addSamples', 'findCharts'], { findCharts: null });
  const host: SpecMocks = mockOf(['detect'], { detect: detect() });
  const reconciler: SpecMocks = { trigger: jest.fn(), updatePublicKey: jest.fn(), notifyWireguard: jest.fn() };
  const peerings: SpecMocks = mockOf(['expirePending'], { expirePending: 0 });
  const events: SpecMocks = { linkUp: jest.fn(), linkDown: jest.fn() };
  const notify = Object.assign(jest.fn(), { resolve: jest.fn() });
  const sink = { forModule: jest.fn().mockReturnValue(notify), signalStateChange: jest.fn() };
  const services = await createInterconnectServices([
    [InterconnectMembersRepository, members],
    [InterconnectLinksRepository, links],
    [InterconnectNetworksRepository, networks],
    [InterconnectChangesRepository, changes],
    [InterconnectSummariesRepository, summaries],
    [SUBSCRIPTIONS, subscriptions],
    [SERVICES, items],
    [SUBSCRIPTION_ADDONS, addons],
    [METRIC_SAMPLES, samples],
    [InterconnectHostService, host],
    [InterconnectEventsService, events],
    [NOTICES, sink],
    [InterconnectQueueService, reconciler],
    [InterconnectToolingService, reconciler],
    [InterconnectPeeringEndService, peerings],
    [NODE_EXECUTION, { canExecute: jest.fn().mockResolvedValue(true) }],
  ]);

  return {
    members,
    links,
    networks,
    changes,
    summaries,
    subscriptions,
    items,
    addons,
    samples,
    host,
    reconciler,
    peerings,
    events,
    notify,
    sink,
    services,
  };
}
