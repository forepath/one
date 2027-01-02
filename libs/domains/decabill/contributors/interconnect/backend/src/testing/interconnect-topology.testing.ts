import { type PortClaim, SERVICES, PORT_CLAIMS } from '@forepath/decabill/backend/util-contributor-host';

import { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
/// <reference types="jest" />
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';

import {
  member,
  ITEM_ID,
  ITEM_2,
  SUB_2,
  link,
  type SpecMocks,
  mockOf,
  network,
  summary,
  item,
} from './interconnect-rows.testing';
import { createInterconnectServices, type InterconnectTestServices } from './interconnect-services.testing';

export const ITEM_3 = 'cccccccc-0000-4000-8000-000000000003';
const a = member('a', { itemId: ITEM_ID });
const b = member('b', { itemId: ITEM_2, subscriptionId: SUB_2, ipv4Address: '10.200.0.2' });
const c = member('c', { itemId: ITEM_3, ipv4Address: '10.200.0.3' });

/** What a test works with: the services, and everything around them as mocks. */
export interface TopologyWorld {
  networks: SpecMocks;
  members: SpecMocks;
  links: SpecMocks;
  summaries: SpecMocks;
  items: SpecMocks;
  saved: InterconnectLinkEntity[];
  portClaims: { listClaimsOfOthers: jest.Mock<Promise<PortClaim[]>, [string, string]> };
  a: InterconnectMemberEntity;
  b: InterconnectMemberEntity;
  c: InterconnectMemberEntity;
  services: InterconnectTestServices;
}

/** Three servers and their links, which only exist in memory. */
export async function createTopologyWorld(): Promise<TopologyWorld> {
  const saved: ReturnType<typeof link>[] = [];
  const networks: SpecMocks = mockOf(['findById', 'listByIds'], { findById: network(), listByIds: [network()] });
  const members: SpecMocks = mockOf(['listByNetworkId', 'listByItemId', 'listByIds'], { listByNetworkId: [a, b, c] });

  members.listByItemId.mockImplementation(async (itemId: string) =>
    [a, b, c].filter((entry) => entry.itemId === itemId),
  );
  const links: SpecMocks = mockOf(['listByNetworkId', 'listByMemberIds', 'deleteByIds', 'save', 'saveMany'], {
    listByNetworkId: [],
  });

  links['build'] = jest.fn((params) =>
    link(params.id, params.memberAId, params.memberBId, { ...params, portA: null, portB: null }),
  );
  links.save.mockImplementation(async (entity) => {
    saved.push(entity);

    return entity;
  });
  links.listByMemberIds.mockImplementation(async (ids: string[]) =>
    saved.filter((entry) => ids.includes(entry.memberAId) || ids.includes(entry.memberBId)),
  );
  const summaries: SpecMocks = mockOf(['listByItemIds'], {
    listByItemIds: [
      summary({
        itemId: ITEM_ID,
        publicIpv4: '203.0.113.1',
        privateNetworks: [
          { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.2', family: 'ipv4', providerMatch: true },
        ],
      }),
      summary({
        itemId: ITEM_2,
        publicIpv4: '203.0.113.2',
        privateNetworks: [
          { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.3', family: 'ipv4', providerMatch: true },
        ],
      }),
    ],
  });
  const items: SpecMocks = mockOf(['findByIdAndSubscriptionId'], {
    findByIdAndSubscriptionId: item({ serverInfoSnapshot: { publicIp: '203.0.113.3' } }),
  });
  const portClaims = {
    listClaimsOfOthers: jest.fn(async (_ownKey: string, _itemId: string): Promise<PortClaim[]> => []),
  };
  const services = await createInterconnectServices([
    [InterconnectNetworksRepository, networks],
    [InterconnectMembersRepository, members],
    [InterconnectLinksRepository, links],
    [InterconnectSummariesRepository, summaries],
    [SERVICES, items],
    [PORT_CLAIMS, portClaims],
  ]);

  return { networks, members, links, summaries, items, saved, portClaims, a, b, c, services };
}
