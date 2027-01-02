import { SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { INTERCONNECT_ADDRESS_CONFLICT_CODE } from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_DEFAULT_SUBNET_METRIC } from '../../constants/interconnect-ranges.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type {
  InterconnectSubnetCreateDto,
  InterconnectSubnetDto,
  InterconnectSubnetUpdateDto,
} from '../../dto/interconnect-subnets.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectSummaryEntity } from '../../entities/interconnect-summary.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPolicyRulesRepository } from '../../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import type { InterconnectSummaryPrivateNetwork } from '../../types/interconnect-summary.types';
import { toSubnetDto } from '../../utils/interconnect-dto.utils';
import { limitReached, unwrap } from '../../utils/interconnect-errors.utils';
import { hostUnderlayPrefixes } from '../../utils/state/interconnect-underlay-prefixes.utils';
import { cidrRange, overlappingPrefix } from '../../utils/validation/interconnect-cidr.utils';
import { validateMetric } from '../../utils/validation/interconnect-numbers.utils';
import { validateAnnouncedPrefix } from '../../utils/validation/interconnect-prefixes.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';

/** Subnets behind gateways and devices that a network reaches. */
@Injectable()
export class InterconnectSubnetsService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly queue: InterconnectQueueService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
  ) {}

  /** Private subnets the Network Manager detected on a member's server (candidates for `detected` subnets). */
  async listSubnetCandidates(
    networkId: string,
    memberId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    const network = await this.access.network(networkId, options);
    const member = await this.memberRules.getMember(network.id, memberId);

    if (member.kind !== 'server' || !member.itemId) return [];

    return (await this.summariesRepository.findByItemId(member.itemId))?.privateNetworks ?? [];
  }

  async listSubnets(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectSubnetDto[]> {
    const network = await this.access.network(networkId, options);

    return (await this.subnetsRepository.listByNetworkId(network.id)).map(toSubnetDto);
  }

  async createSubnet(
    networkId: string,
    dto: InterconnectSubnetCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectSubnetDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.memberRules.getMember(network.id, dto.memberId);

    await this.access.assertMemberHostWritable(member, options);

    const external = member.kind === 'external';

    if (!external && member.role !== 'gateway') {
      throw new BadRequestException('Only gateway servers and external devices announce subnets');
    }

    if ((await this.subnetsRepository.countByMemberId(member.id)) >= INTERCONNECT_SETTINGS.values.maxSubnetsPerMember) {
      throw limitReached(`At most ${INTERCONNECT_SETTINGS.values.maxSubnetsPerMember} subnets per member`);
    }

    const networks = await this.networksRepository.listByUserId(network.userId);
    const cidr = unwrap(
      validateAnnouncedPrefix(dto.cidr, {
        overlayCidrs: networks.flatMap((entry) => [entry.ipv4Cidr, ...(entry.ipv6Cidr ? [entry.ipv6Cidr] : [])]),
      }),
    ).cidr;
    const source = dto.source ?? 'manual';
    const summary = member.itemId ? await this.summariesRepository.findByItemId(member.itemId) : null;
    // Self-lockout guard: the gateway's own public underlay never becomes a mesh route of the other members. A subnet
    // behind a device is routed on every server, so it must not overlap a network of any of them.
    const underlay = external
      ? await this.serversUnderlay(network.id, member)
      : await this.gatewayUnderlay(member, summary);
    const lockout = overlappingPrefix(cidr, underlay);

    if (lockout) {
      throw new ConflictException({
        message: external
          ? `The subnet overlaps a network of a server in this network (${lockout})`
          : `The subnet overlaps the underlay of the gateway (${lockout})`,
        code: INTERCONNECT_ADDRESS_CONFLICT_CODE,
      });
    }

    if (source === 'detected') {
      const candidates = summary?.privateNetworks ?? [];

      if (!candidates.some((candidate) => cidrRange(candidate.cidr)?.cidr === cidr)) {
        throw new BadRequestException('The subnet was not detected on this server');
      }
    }

    const announced = await this.subnetsRepository.listByNetworkId(network.id);

    if (announced.some((subnet) => subnet.memberId === member.id && subnet.cidr === cidr)) {
      throw new ConflictException('The member announces this subnet already');
    }

    const subnet = await this.subnetsRepository.save(
      this.subnetsRepository.build({
        networkId: network.id,
        memberId: member.id,
        cidr,
        metric: unwrap(validateMetric(dto.metric, INTERCONNECT_DEFAULT_SUBNET_METRIC)),
        source,
      }),
    );

    await this.queue.triggerNetwork(network.id);
    await this.history.record(network, options, 'subnet.create', {
      subnetId: subnet.id,
      cidr,
      memberId: member.id,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'subnet',
      action: 'create',
      resourceId: subnet.id,
      networkId: network.id,
    });

    return toSubnetDto(subnet);
  }

  async updateSubnet(
    networkId: string,
    subnetId: string,
    dto: InterconnectSubnetUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectSubnetDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const subnet = await this.subnetsRepository.findByIdAndNetworkId(subnetId, network.id);

    if (!subnet) throw new NotFoundException('Subnet not found');

    subnet.metric = unwrap(validateMetric(dto.metric, subnet.metric));
    await this.subnetsRepository.save(subnet);
    await this.queue.triggerNetwork(network.id);
    await this.audit.record(network.userId, options, {
      resourceType: 'subnet',
      action: 'update',
      resourceId: subnet.id,
      networkId: network.id,
    });

    return toSubnetDto(subnet);
  }

  async deleteSubnet(networkId: string, subnetId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.writableNetwork(networkId, options);
    const subnet = await this.subnetsRepository.findByIdAndNetworkId(subnetId, network.id);

    if (!subnet) throw new NotFoundException('Subnet not found');

    await this.policyRulesRepository.deleteByRef(network.id, subnet.id);
    await this.subnetsRepository.deleteById(subnet.id);
    await this.queue.triggerNetwork(network.id);
    await this.history.record(network, options, 'subnet.delete', { subnetId: subnet.id, cidr: subnet.cidr });
    await this.audit.record(network.userId, options, {
      resourceType: 'subnet',
      action: 'delete',
      resourceId: subnet.id,
      networkId: network.id,
    });
  }

  /** Networks the servers of a network must keep reaching outside the mesh, plus the endpoints of a device's links. */
  private async serversUnderlay(networkId: string, device: InterconnectMemberEntity): Promise<string[]> {
    const [members, links] = await Promise.all([
      this.membersRepository.listByNetworkId(networkId),
      this.linksRepository.listByMemberIds([device.id]),
    ]);
    const prefixes = links.flatMap((link) => [link.endpointA, link.endpointB]);

    for (const server of members.filter((entry) => entry.kind === 'server')) {
      const summary = server.itemId ? await this.summariesRepository.findByItemId(server.itemId) : null;

      prefixes.push(...hostUnderlayPrefixes(summary), ...(await this.gatewayUnderlay(server, summary)));
    }

    return prefixes.filter((cidr): cidr is string => !!cidr && !!cidrRange(cidr));
  }

  /** Public addresses and primary interface networks of a gateway (summary, else the provider snapshot). */
  private async gatewayUnderlay(
    member: InterconnectMemberEntity,
    summary: InterconnectSummaryEntity | null,
  ): Promise<string[]> {
    const prefixes = [
      ...(summary?.publicIpv4 ? [`${summary.publicIpv4}/32`] : []),
      ...(summary?.publicIpv6 ? [`${summary.publicIpv6}/128`] : []),
      ...(summary?.primaryNetworks ?? []),
    ];

    if (!summary?.publicIpv4 && member.itemId && member.subscriptionId) {
      const item = await this.services.findByIdAndSubscriptionId(member.itemId, member.subscriptionId);
      const publicIp = item?.serverInfoSnapshot?.['publicIp'];

      if (typeof publicIp === 'string' && cidrRange(publicIp.trim())) prefixes.push(publicIp.trim());
    }

    return prefixes.filter((cidr) => !!cidrRange(cidr));
  }
}
