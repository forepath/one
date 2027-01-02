import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import { INTERCONNECT_HUB_REQUIRED_CODE } from '../../constants/interconnect-codes.constants';
import type { InterconnectMemberDto, InterconnectMemberUpdateDto } from '../../dto/interconnect-members.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPolicyRulesRepository } from '../../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import type { InterconnectMemberRole } from '../../types/interconnect-model.types';
import { toMemberDto } from '../../utils/interconnect-dto.utils';
import { unwrap } from '../../utils/interconnect-errors.utils';
import { externalMembersWithoutTransit } from '../../utils/interconnect-topology.utils';
import { validateMemberName } from '../../utils/validation/interconnect-texts.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';
import { InterconnectGatewayPeeringsService } from '../peerings/interconnect-gateway-peerings.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';
import { InterconnectTransitSecretsService } from '../reconcile/interconnect-transit-secrets.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';
import { InterconnectUsesService } from './interconnect-uses.service';

/** Changes of members, and how they leave. */
@Injectable()
export class InterconnectMembersService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly queue: InterconnectQueueService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
    private readonly uses: InterconnectUsesService,
    private readonly gatewayPeerings: InterconnectGatewayPeeringsService,
  ) {}

  async updateMember(
    networkId: string,
    memberId: string,
    dto: InterconnectMemberUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectMemberDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.memberRules.getMember(network.id, memberId);

    await this.access.assertMemberHostWritable(member, options);

    if (dto.name !== undefined) member.name = unwrap(validateMemberName(dto.name));

    const roleChanged = dto.role !== undefined && dto.role !== member.role;

    if (roleChanged) {
      if (member.kind === 'external' && dto.role !== 'member') {
        throw new BadRequestException('External members are always plain members');
      }

      const members = await this.membersRepository.listByNetworkId(network.id);
      const next = members.map((entry) =>
        entry.id === member.id ? { ...entry, role: dto.role as InterconnectMemberRole } : entry,
      );

      if (externalMembersWithoutTransit(next)) {
        throw new ConflictException({
          message: 'External members need a hub or gateway server in the network',
          code: INTERCONNECT_HUB_REQUIRED_CODE,
        });
      }

      this.memberRules.assertTopology(next);

      if (member.role === 'gateway' && dto.role !== 'gateway') {
        if ((await this.subnetsRepository.countByMemberId(member.id)) > 0) {
          throw new ConflictException('Remove the subnets this gateway announces first');
        }

        await this.gatewayPeerings.revokePeeringsOfGateway(member.id, options);
      }

      member.role = dto.role as InterconnectMemberRole;
    }

    await this.membersRepository.save(member);

    if (roleChanged) {
      await this.topology.syncNetwork(network.id);
      await this.queue.triggerNetwork(network.id);
    }

    await this.history.record(network, options, 'member.update', { memberId: member.id, role: member.role }, member.id);
    await this.audit.record(network.userId, options, {
      resourceType: 'member',
      action: 'update',
      resourceId: member.id,
      networkId: network.id,
    });

    return toMemberDto(member);
  }

  async removeMember(networkId: string, memberId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.memberRules.getMember(network.id, memberId);

    await this.access.assertMemberHostWritable(member, options);
    await this.uses.assertNotInUse(network.id, member.id);

    const members = await this.membersRepository.listByNetworkId(network.id);
    const remaining = members.filter((entry) => entry.id !== member.id);

    if (externalMembersWithoutTransit(remaining)) {
      throw new ConflictException({
        message: 'Remove the external members first: they need a hub or gateway server',
        code: INTERCONNECT_HUB_REQUIRED_CODE,
      });
    }

    const itemIds = await this.queue.itemIdsOfNetworks([network.id]);

    await this.gatewayPeerings.revokePeeringsOfGateway(member.id, options);
    await this.removeMemberRows(network, member);
    this.queue.trigger(itemIds);
    await this.history.record(network, options, 'member.remove', { memberId: member.id, kind: member.kind });
    await this.audit.record(network.userId, options, {
      resourceType: 'member',
      action: 'remove',
      resourceId: member.id,
      networkId: network.id,
      subscriptionId: member.subscriptionId,
      itemId: member.itemId,
    });
  }

  /**
   * The server leaves every network (deactivation, subscription end): peerings of its gateways are revoked, its rows
   * go. Returns the other servers whose host state changed (to reconcile).
   */
  async leaveAllNetworks(itemId: string, reason: 'deactivation' | 'subscription-teardown'): Promise<string[]> {
    const members = await this.membersRepository.listByItemId(itemId);

    if (members.length === 0) return [];

    const networkIds = [...new Set(members.map((member) => member.networkId))];
    const networks = new Map(
      (await this.networksRepository.listByIds(networkIds)).map((network) => [network.id, network]),
    );
    const itemIds = await this.queue.itemIdsOfNetworks(networkIds);
    const system: InterconnectAccessOptions = { asAdmin: true };

    for (const member of members) {
      const network = networks.get(member.networkId);

      if (!network) continue;

      await this.gatewayPeerings.revokePeeringsOfGateway(member.id, system);
      await this.removeMemberRows(network, member);
      await this.history.record(network, system, 'member.remove', { memberId: member.id, kind: 'server', reason });
    }

    return itemIds.filter((id) => id !== itemId);
  }

  /** Database part of a member leaving (links, subnets and BGP peers cascade; policy rules referring to it go). */
  async removeMemberRows(network: InterconnectNetworkEntity, member: InterconnectMemberEntity): Promise<void> {
    const links = await this.linksRepository.listByMemberIds([member.id]);

    for (const link of links) this.secrets.dropPsk(link.id);

    const subnets = await this.subnetsRepository.listByMemberId(member.id);

    await this.policyRulesRepository.deleteByRef(network.id, member.id);

    for (const subnet of subnets) await this.policyRulesRepository.deleteByRef(network.id, subnet.id);

    await this.membersRepository.deleteById(member.id);
    await this.topology.syncNetwork(network.id);
    this.events.memberLeft(network.userId, {
      networkId: network.id,
      memberId: member.id,
      kind: member.kind,
      subscriptionId: member.subscriptionId,
      itemId: member.itemId,
    });
  }
}
