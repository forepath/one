import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { INTERCONNECT_HUB_REQUIRED_CODE } from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type {
  InterconnectExternalConfigDto,
  InterconnectExternalMemberCreateDto,
  InterconnectExternalMemberResultDto,
} from '../../dto/interconnect-members.dto';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { deriveMemberIpv6Address } from '../../utils/interconnect-allocation.utils';
import { toMemberDto } from '../../utils/interconnect-dto.utils';
import { limitReached, unwrap } from '../../utils/interconnect-errors.utils';
import { externalMembersWithoutTransit } from '../../utils/interconnect-topology.utils';
import { computeExternalPeerConfig } from '../../utils/state/interconnect-external-config.utils';
import { validateListenPort } from '../../utils/validation/interconnect-numbers.utils';
import { validateEndpointHost, validateWireguardKey } from '../../utils/validation/interconnect-peers.utils';
import { validateMemberName } from '../../utils/validation/interconnect-texts.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';
import { InterconnectTransitSecretsService } from '../reconcile/interconnect-transit-secrets.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';

/** Devices of a customer that join with WireGuard, and their configuration. */
@Injectable()
export class InterconnectExternalMembersService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly queue: InterconnectQueueService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
  ) {}

  async addExternalMember(
    networkId: string,
    dto: InterconnectExternalMemberCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectExternalMemberResultDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const members = await this.membersRepository.listByNetworkId(network.id);

    if (members.length >= INTERCONNECT_SETTINGS.values.maxMembersPerNetwork) {
      throw limitReached(`At most ${INTERCONNECT_SETTINGS.values.maxMembersPerNetwork} members per network`);
    }

    if (
      members.filter((member) => member.kind === 'external').length >=
      INTERCONNECT_SETTINGS.values.maxExternalMembersPerNetwork
    ) {
      throw limitReached(
        `At most ${INTERCONNECT_SETTINGS.values.maxExternalMembersPerNetwork} external members per network`,
      );
    }

    const publicKey = unwrap(validateWireguardKey(dto.publicKey));

    if (members.some((member) => member.publicKey === publicKey)) {
      throw new ConflictException('This public key is used by another member');
    }

    const presharedKey = dto.pskEnabled ? unwrap(validateWireguardKey(dto.presharedKey ?? '')) : null;
    const ipv4Address = this.memberRules.allocateAddress(network, members);
    const candidate = this.membersRepository.build({
      networkId: network.id,
      kind: 'external',
      name: unwrap(validateMemberName(dto.name)),
      role: 'member',
      ipv4Address,
      ipv6Address: network.ipv6Cidr ? deriveMemberIpv6Address(network.ipv6Cidr, network.ipv4Cidr, ipv4Address) : null,
      publicKey,
      endpointHost: unwrap(validateEndpointHost(dto.endpointHost)),
      listenPort: unwrap(validateListenPort(dto.listenPort)),
      status: 'active',
      syncStatus: 'pending',
    });

    if (externalMembersWithoutTransit([...members, candidate])) {
      throw new ConflictException({
        message: 'External members need a hub or gateway server in the network',
        code: INTERCONNECT_HUB_REQUIRED_CODE,
      });
    }

    this.memberRules.assertTopology([...members, candidate]);

    const member = await this.membersRepository.save(candidate);
    const sync = await this.topology.syncNetwork(network.id);

    if (presharedKey) {
      for (const link of sync.created.filter(
        (entry) => entry.memberAId === member.id || entry.memberBId === member.id,
      )) {
        link.pskEnabled = true;
        link.pskGeneration = 1;
        await this.linksRepository.save(link);
        this.secrets.putPsk(link.id, 1, presharedKey);
      }
    }

    await this.history.record(network, options, 'member.add', { memberId: member.id, kind: 'external' }, member.id);
    await this.queue.triggerNetwork(network.id);
    this.events.memberJoined(network.userId, { networkId: network.id, memberId: member.id, kind: 'external' });
    await this.audit.record(network.userId, options, {
      resourceType: 'member',
      action: 'add',
      resourceId: member.id,
      networkId: network.id,
    });

    return { member: toMemberDto(member), config: await this.buildConfig(network, member.id) };
  }

  async getExternalConfig(
    networkId: string,
    memberId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectExternalConfigDto> {
    const network = await this.access.network(networkId, options);
    const member = await this.memberRules.getMember(network.id, memberId);

    if (member.kind !== 'external') throw new BadRequestException('Only external members have a device configuration');

    return await this.buildConfig(network, member.id);
  }

  private async buildConfig(
    network: InterconnectNetworkEntity,
    memberId: string,
  ): Promise<InterconnectExternalConfigDto> {
    const [members, links, subnets] = await Promise.all([
      this.membersRepository.listByNetworkId(network.id),
      this.linksRepository.listByNetworkId(network.id),
      this.subnetsRepository.listByNetworkId(network.id),
    ]);
    const config = computeExternalPeerConfig({ memberId, networks: [network], members, links, subnets });

    if (!config) throw new NotFoundException('Member not found');

    return { memberId, networkId: network.id, ...config };
  }
}
