import { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
/// <reference types="jest" />
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import { InterconnectAccessService } from '../services/interconnect-access.service';
import { InterconnectAuditService } from '../services/interconnect-audit.service';
import { InterconnectEventsService } from '../services/interconnect-events.service';
import { InterconnectTopologyService } from '../services/links/interconnect-topology.service';
import { InterconnectQueueService } from '../services/reconcile/interconnect-queue.service';

import {
  NETWORK_ID,
  USER_ID,
  network,
  OTHER_USER_ID,
  type SpecMocks,
  mockOf,
  member,
  ITEM_ID,
  ITEM_2,
} from './interconnect-rows.testing';
import { createInterconnectServices, type InterconnectTestServices } from './interconnect-services.testing';
export const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';

export function peering(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

const networkA = network();
const networkB = network({ id: NETWORK_B, userId: OTHER_USER_ID, name: 'partner', ipv4Cidr: '10.200.1.0/24' });

/** What a test works with: the services, and everything around them as mocks. */
export interface PeeringsWorld {
  access: SpecMocks;
  networks: SpecMocks;
  members: SpecMocks;
  subnets: SpecMocks;
  links: SpecMocks;
  peerings: SpecMocks;
  topology: SpecMocks;
  reconciler: SpecMocks;
  events: SpecMocks;
  audit: SpecMocks;
  networkA: InterconnectNetworkEntity;
  networkB: InterconnectNetworkEntity;
  services: InterconnectTestServices;
}

/** Two networks of different customers, with stored rows that only exist in memory. */
export async function createPeeringsWorld(): Promise<PeeringsWorld> {
  const access: SpecMocks = mockOf(['network', 'writableNetwork', 'assertMemberHostWritable'], {
    network: networkA,
    writableNetwork: networkA,
  });
  const networks: SpecMocks = mockOf(['findById', 'listByIds'], { findById: networkA, listByIds: [] });
  const members: SpecMocks = mockOf(['findByIdAndNetworkId', 'findById', 'listByIds'], {
    findByIdAndNetworkId: member('gw-a', { role: 'gateway' }),
    findById: member('gw-a', { role: 'gateway' }),
    listByIds: [member('gw-a', { itemId: ITEM_ID }), member('gw-b', { itemId: ITEM_2 })],
  });
  const subnets: SpecMocks = mockOf(['listByNetworkId'], { listByNetworkId: [] });
  const links: SpecMocks = mockOf(['deleteByPeeringId']);
  const peerings: SpecMocks = mockOf(
    [
      'listByNetworkId',
      'findByNetworkIdAndId',
      'findPendingByTokenHash',
      'countOpenByNetworkId',
      'save',
      'accept',
      'transitionStatus',
      'setLinkId',
      'findById',
      'listExpiredPending',
      'updatePrefixes',
    ],
    {
      listByNetworkId: [],
      countOpenByNetworkId: 0,
      accept: true,
      transitionStatus: true,
      listExpiredPending: [],
      updatePrefixes: true,
    },
  );

  peerings['build'] = jest.fn((params) => peering({ ...params }));
  peerings.save.mockImplementation(async (entity) => entity);
  const topology: SpecMocks = mockOf(['createPeeringLink'], { createPeeringLink: { id: 'link-p' } });
  const reconciler: SpecMocks = { trigger: jest.fn() };
  const events: SpecMocks = mockOf(['peeringRequested', 'peeringAccepted', 'peeringRevoked']);
  const audit: SpecMocks = mockOf(['record']);
  const services = await createInterconnectServices([
    [InterconnectAccessService, access],
    [InterconnectNetworksRepository, networks],
    [InterconnectMembersRepository, members],
    [InterconnectSubnetsRepository, subnets],
    [InterconnectLinksRepository, links],
    [InterconnectPeeringsRepository, peerings],
    [InterconnectAuditService, audit],
    [InterconnectQueueService, reconciler],
    [InterconnectTopologyService, topology],
    [InterconnectEventsService, events],
  ]);

  return {
    access,
    networks,
    members,
    subnets,
    links,
    peerings,
    topology,
    reconciler,
    events,
    audit,
    networkA,
    networkB,
    services,
  };
}
