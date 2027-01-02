import { ConflictException, Injectable } from '@nestjs/common';

import {
  INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE,
  INTERCONNECT_FOREIGN_FRR_CONFIG_CODE,
  INTERCONNECT_POOL_EXHAUSTED_CODE,
} from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type { InterconnectRoutingDto, InterconnectRoutingUpdateDto } from '../../dto/interconnect-routing.dto';
import { InterconnectBgpPeersRepository } from '../../repositories/interconnect-bgp-peers.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { allocateAsn } from '../../utils/interconnect-allocation.utils';
import { toBgpPeerDto } from '../../utils/interconnect-dto.utils';
import { unwrap } from '../../utils/interconnect-errors.utils';
import { interconnectAsnRange } from '../../utils/interconnect-ranges.utils';
import { validateAsn, validateOspfArea } from '../../utils/validation/interconnect-numbers.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';

/** Static or dynamic routing of a network (OSPF, BGP, BFD). */
@Injectable()
export class InterconnectRoutingService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly bgpPeersRepository: InterconnectBgpPeersRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly queue: InterconnectQueueService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
  ) {}

  async getRouting(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectRoutingDto> {
    const network = await this.access.network(networkId, options);

    return {
      mode: network.mode,
      asn: network.asn,
      ospfArea: network.ospfArea,
      bfd: network.bfd,
      dynamicRoutingEnabled: INTERCONNECT_SETTINGS.values.dynamicRoutingEnabled,
      bgpPeers: (await this.bgpPeersRepository.listByNetworkId(network.id)).map(toBgpPeerDto),
    };
  }

  async updateRouting(
    networkId: string,
    dto: InterconnectRoutingUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectRoutingDto> {
    const network = await this.access.writableNetwork(networkId, options);

    if (dto.mode === 'dynamic' && network.mode !== 'dynamic') {
      if (!INTERCONNECT_SETTINGS.values.dynamicRoutingEnabled) {
        throw new ConflictException({
          message: 'Dynamic routing is not available',
          code: INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE,
        });
      }

      const members = (await this.membersRepository.listByNetworkId(network.id)).filter((member) => member.itemId);

      for (const member of members) {
        await this.access.assertMemberHostWritable(member, options);
        await this.memberRules.assertSingleDynamicNetwork(member.itemId as string, network.id);
      }

      const summaries = await this.summariesRepository.listByItemIds(members.map((member) => member.itemId as string));

      if (summaries.some((summary) => summary.frrForeign)) {
        throw new ConflictException({
          message: 'A server of the network has an FRR configuration that Decabill did not write',
          code: INTERCONNECT_FOREIGN_FRR_CONFIG_CODE,
        });
      }

      if (network.asn === null) {
        const asn = allocateAsn(interconnectAsnRange(), await this.networksRepository.listUsedAsns());

        if (asn === null)
          throw new ConflictException({ message: 'No private ASN is free', code: INTERCONNECT_POOL_EXHAUSTED_CODE });

        network.asn = unwrap(validateAsn(asn));
      }
    }

    if (dto.mode !== undefined) network.mode = dto.mode;

    if (dto.ospfArea !== undefined) network.ospfArea = unwrap(validateOspfArea(dto.ospfArea));

    if (dto.bfd !== undefined) network.bfd = dto.bfd;

    await this.networksRepository.save(network);
    await this.queue.triggerNetwork(network.id);
    await this.history.record(network, options, 'routing.update', {
      mode: network.mode,
      ospfArea: network.ospfArea,
      bfd: network.bfd,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'routing',
      action: 'update',
      resourceId: network.id,
      networkId: network.id,
    });

    return await this.getRouting(network.id, options);
  }
}
