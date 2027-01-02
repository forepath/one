import { ConflictException, Injectable } from '@nestjs/common';

import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectPeeringLookupService } from './interconnect-peering-lookup.service';

/** Ends peerings and invitations. */
@Injectable()
export class InterconnectPeeringEndService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly queue: InterconnectQueueService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    private readonly peeringLookup: InterconnectPeeringLookupService,
  ) {}

  async revoke(networkId: string, peeringId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.writableNetwork(networkId, options);
    const peering = await this.peeringLookup.getPeering(network.id, peeringId);

    if (!(await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked'))) {
      throw new ConflictException('The peering is no longer open');
    }

    const itemIds = await this.peeringLookup.listGatewayItemIds(peering);

    await this.linksRepository.deleteByPeeringId(peering.id);
    this.queue.trigger(itemIds);

    const otherId = peering.networkAId === network.id ? peering.networkBId : peering.networkAId;
    const other = otherId ? await this.networksRepository.findById(otherId) : null;

    // The revoking side knows already; an administrator's revocation is announced to both sides.
    this.events.peeringRevoked(
      network.userId,
      { peeringId: peering.id, networkId: network.id },
      options.asAdmin ? { networkName: network.name, peerNetworkName: other?.name ?? null } : undefined,
    );

    if (other) {
      this.events.peeringRevoked(
        other.userId,
        { peeringId: peering.id, networkId: other.id },
        { networkName: other.name, peerNetworkName: network.name },
      );
    }

    await this.audit.record(network.userId, options, {
      resourceType: 'peering',
      action: 'revoke',
      resourceId: peering.id,
      networkId: network.id,
    });
  }

  /** Job: pending invitations past their expiry become `expired` (the token hash is cleared). */
  async expirePending(now: Date): Promise<number> {
    let expired = 0;

    for (const peering of await this.peeringsRepository.listExpiredPending(now)) {
      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending'], 'expired')) expired += 1;
    }

    return expired;
  }
}
