import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import type { InterconnectPeeringEntity } from '../../entities/interconnect-peering.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';

/** Peerings of a network and who takes part in them. */
@Injectable()
export class InterconnectPeeringLookupService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
  ) {}

  async getOpenPeering(networkId: string, peeringId: string): Promise<InterconnectPeeringEntity> {
    const peering = await this.getPeering(networkId, peeringId);

    if (peering.status !== 'pending' && peering.status !== 'active') {
      throw new ConflictException('The peering is no longer open');
    }

    return peering;
  }

  async findOtherNetwork(
    peering: InterconnectPeeringEntity,
    networkId: string,
  ): Promise<InterconnectNetworkEntity | null> {
    const otherId = peering.networkAId === networkId ? peering.networkBId : peering.networkAId;

    return otherId ? await this.networksRepository.findById(otherId) : null;
  }

  async getPeering(networkId: string, peeringId: string): Promise<InterconnectPeeringEntity> {
    const peering = await this.peeringsRepository.findByNetworkIdAndId(networkId, peeringId);

    if (!peering) throw new NotFoundException('Peering not found');

    return peering;
  }

  async listGatewayItemIds(peering: InterconnectPeeringEntity): Promise<string[]> {
    const ids = [peering.gatewayAMemberId, peering.gatewayBMemberId].filter((id): id is string => !!id);

    return (await this.membersRepository.listByIds(ids))
      .map((member) => member.itemId)
      .filter((id): id is string => !!id);
  }
}
