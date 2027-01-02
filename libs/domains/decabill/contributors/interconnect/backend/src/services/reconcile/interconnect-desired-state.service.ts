import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { Inject, Injectable } from '@nestjs/common';

import { INTERCONNECT_NM_OWNER_MODULE } from '../../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectSummaryEntity } from '../../entities/interconnect-summary.entity';
import { InterconnectBgpPeersRepository } from '../../repositories/interconnect-bgp-peers.repository';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from '../../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { DesiredHost } from '../../types/interconnect-reconcile.types';
import { hostBundleHash, planOwnedRows } from '../../utils/interconnect-owned-rows.utils';
import { interconnectWarning } from '../../utils/interconnect-warnings.utils';
import { computeHostDesiredState } from '../../utils/state/interconnect-desired-state.utils';
import { hostUnderlayPrefixes } from '../../utils/state/interconnect-underlay-prefixes.utils';
import { cidrRange } from '../../utils/validation/interconnect-cidr.utils';

/** What a server should run, from the database. */
@Injectable()
export class InterconnectDesiredStateService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly bgpPeersRepository: InterconnectBgpPeersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    private readonly usesRepository: InterconnectNetworkUsesRepository,
  ) {}

  /** Desired host state from the database (all memberships of the server, peer networks of active peerings). */
  async computeDesiredState(
    itemId: string,
    localMembers: readonly InterconnectMemberEntity[],
    summary: InterconnectSummaryEntity,
  ): Promise<DesiredHost> {
    const localNetworkIds = [...new Set(localMembers.map((member) => member.networkId))];
    const localIds = localMembers.map((member) => member.id);
    const peerings = await this.peeringsRepository.listActiveByNetworkIds(localNetworkIds);
    const networkIds = [
      ...new Set([
        ...localNetworkIds,
        ...peerings.flatMap((peering) => [peering.networkAId, peering.networkBId].filter((id): id is string => !!id)),
      ]),
    ];
    const [networks, members, networkLinks, ownLinks, subnets, policyRules, bgpPeers] = await Promise.all([
      this.networksRepository.listByIds(networkIds),
      this.membersRepository.listByNetworkIds(networkIds),
      this.linksRepository.listByNetworkIds(localNetworkIds),
      this.linksRepository.listByMemberIds(localIds),
      this.subnetsRepository.listByNetworkIds(networkIds),
      this.policyRulesRepository.listByNetworkIds(localNetworkIds),
      this.bgpPeersRepository.listByMemberIds(localIds),
    ]);
    const links = [...new Map([...networkLinks, ...ownLinks].map((link) => [link.id, link])).values()];
    const localIdSet = new Set(localIds);
    const frrUsable = !summary.frrForeign;
    const state = computeHostDesiredState({
      itemId,
      networks,
      members,
      links,
      subnets: subnets.map((subnet) => ({
        ...subnet,
        interface: localIdSet.has(subnet.memberId)
          ? (summary.privateNetworks.find((network) => cidrRange(network.cidr)?.cidr === cidrRange(subnet.cidr)?.cidr)
              ?.interface ?? null)
          : null,
      })),
      policyRules,
      networkUses: (await this.usesRepository.listByNetworkIds(localNetworkIds)) ?? [],
      peerings,
      bgpPeers,
      underlayPrefixes: hostUnderlayPrefixes(summary),
      exactInterfaceOpenings: summary.firewallBackend === 'firewalld',
      dockerDetected: summary.dockerDetected,
    });
    const needsFrr = !!state.frr && frrUsable && !summary.frrInstalled;

    if (state.frr && (!frrUsable || !summary.frrInstalled)) {
      state.warnings.push(
        interconnectWarning(frrUsable ? 'INTERCONNECT_FRR_PENDING' : 'INTERCONNECT_FOREIGN_FRR_CONFIG'),
      );
      state.frr = null;
    }

    if (!summary.wireguardAvailable && state.links.some((link) => link.transport === 'wireguard')) {
      state.warnings.push(interconnectWarning('INTERCONNECT_WIREGUARD_UNAVAILABLE'));
    }

    return {
      state,
      links,
      members,
      needsFrr,
      ownSubnets: subnets.filter((subnet) => localIdSet.has(subnet.memberId)),
    };
  }

  /**
   * Whether the server runs exactly what the database wants now (links, traffic policy, openings): the last confirmed
   * change is compared with the desired state, the server is not contacted.
   */
  async isApplied(itemId: string): Promise<boolean> {
    const members = (await this.membersRepository.listByItemId(itemId)).filter((member) => member.kind === 'server');
    const summary = await this.summariesRepository.findByItemId(itemId);
    const subscriptionId = members[0]?.subscriptionId;

    if (!subscriptionId || !summary?.appliedHash) return false;

    const { state } = await this.computeDesiredState(itemId, members, summary);
    const owned = await this.networkManager.listOwned({ subscriptionId, itemId }, INTERCONNECT_NM_OWNER_MODULE);

    return hostBundleHash(state, planOwnedRows(state, owned).desiredKeys) === summary.appliedHash;
  }
}
