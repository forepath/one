import { Injectable } from '@nestjs/common';

import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

/** Ends the peerings of a gateway that leaves its network or its role. */
@Injectable()
export class InterconnectGatewayPeeringsService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly queue: InterconnectQueueService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
  ) {}

  async revokePeeringsOfGateway(memberId: string, options: InterconnectAccessOptions): Promise<void> {
    const member = await this.membersRepository.findById(memberId);

    if (!member) return;

    for (const peering of await this.peeringsRepository.listByNetworkId(member.networkId)) {
      if (peering.gatewayAMemberId !== memberId && peering.gatewayBMemberId !== memberId) continue;

      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked')) {
        const itemIds = await this.queue.itemIdsOfNetworks(
          [peering.networkAId, peering.networkBId].filter((id): id is string => !!id),
        );

        await this.linksRepository.deleteByPeeringId(peering.id);
        this.queue.trigger(itemIds);

        const networks = await this.networksRepository.listByIds(
          [peering.networkAId, peering.networkBId].filter((id): id is string => !!id),
        );

        for (const network of networks) {
          this.events.peeringRevoked(network.userId, { peeringId: peering.id, networkId: network.id });
        }

        const owner = networks.find((network) => network.id === member.networkId)?.userId;

        if (!owner) continue;

        await this.audit.record(owner, options, {
          resourceType: 'peering',
          action: 'revoke',
          resourceId: peering.id,
          networkId: member.networkId,
        });
      }
    }
  }
}
