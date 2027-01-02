import {
  isLiveAccessibleSubscriptionStatus,
  OS_IMAGE_CONFIG_KEY,
  ProvisioningStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { INTERCONNECT_MODULE_KEY } from '../../constants/interconnect.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type { InterconnectMemberDto, InterconnectServerMemberCreateDto } from '../../dto/interconnect-members.dto';
import type { InterconnectJoinableServiceDto } from '../../dto/interconnect-networks.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import type { InterconnectMemberRole } from '../../types/interconnect-model.types';
import { deriveMemberIpv6Address } from '../../utils/interconnect-allocation.utils';
import { findInterconnectRow } from '../../utils/interconnect-config.utils';
import { toMemberDto } from '../../utils/interconnect-dto.utils';
import { limitReached, unwrap } from '../../utils/interconnect-errors.utils';
import { validateMemberName } from '../../utils/validation/interconnect-texts.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';

/** Servers of a customer that join a network. */
@Injectable()
export class InterconnectServerMembersService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly topology: InterconnectTopologyService,
    private readonly queue: InterconnectQueueService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
  ) {}

  /**
   * Services of a customer that can join a network (live subscription, server created, Interconnect active) with the
   * networks they are in already. Customers: their own; admins name the customer (the network owner).
   */
  async listJoinableServices(
    userId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectJoinableServiceDto[]> {
    const items = await this.services.findLiveProvisionedWithActiveModule(userId, INTERCONNECT_MODULE_KEY);

    if (items.length === 0) return [];

    const memberships = new Map<string, string[]>();

    for (const member of await this.membersRepository.listByItemIds(items.map((item) => item.id))) {
      if (!member.itemId) continue;

      memberships.set(member.itemId, [...(memberships.get(member.itemId) ?? []), member.networkId]);
    }

    return items.map((item) => {
      const osImage = item.configSnapshot?.[OS_IMAGE_CONFIG_KEY];

      return {
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        subscriptionNumber: item.subscription?.number ?? '',
        hostname: item.hostname?.trim() || null,
        name: item.displayName?.trim() || item.subscription?.plan?.name || null,
        planName: item.subscription?.plan?.name ?? null,
        ...(options.asAdmin && item.providerReference ? { providerReference: item.providerReference } : {}),
        ...(typeof osImage === 'string' && osImage ? { osImage } : {}),
        suspended: !!item.suspendedAt,
        memberships: memberships.get(item.id) ?? [],
      };
    });
  }

  async addServerMember(
    networkId: string,
    dto: InterconnectServerMemberCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectMemberDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const subscription = await this.subscriptions.findById(dto.subscriptionId);

    // Only the network owner's own services (admins too: cross-customer meshes go through peering).
    if (
      !subscription ||
      subscription.userId !== network.userId ||
      !isLiveAccessibleSubscriptionStatus(subscription.status)
    ) {
      throw new NotFoundException(`Subscription item ${dto.itemId} not found`);
    }

    const item = await this.services.findByIdAndSubscriptionId(dto.itemId, dto.subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${dto.itemId} not found`);
    }

    if (!findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(subscription.id))) {
      throw new BadRequestException('Interconnect is not enabled for this service');
    }

    if (item.suspendedAt && !options.asAdmin) {
      await this.access.assertMemberHostWritable(
        { kind: 'server', itemId: item.id, subscriptionId: item.subscriptionId } as InterconnectMemberEntity,
        options,
      );
    }

    if (await this.membersRepository.findByNetworkIdAndItemId(network.id, item.id)) {
      throw new ConflictException('The service is a member of this network already');
    }

    const members = await this.membersRepository.listByNetworkId(network.id);

    if (members.length >= INTERCONNECT_SETTINGS.values.maxMembersPerNetwork) {
      throw limitReached(`At most ${INTERCONNECT_SETTINGS.values.maxMembersPerNetwork} members per network`);
    }

    if (network.mode === 'dynamic') await this.memberRules.assertSingleDynamicNetwork(item.id, network.id);

    const role: InterconnectMemberRole = dto.role ?? 'member';
    const name = unwrap(
      validateMemberName(dto.name?.trim() || item.hostname?.trim() || item.displayName?.trim() || 'server'),
    );
    const ipv4Address = this.memberRules.allocateAddress(network, members);
    const summary = await this.summariesRepository.findByItemId(item.id);
    const candidate = this.membersRepository.build({
      networkId: network.id,
      kind: 'server',
      subscriptionId: subscription.id,
      itemId: item.id,
      name,
      role,
      ipv4Address,
      ipv6Address: network.ipv6Cidr ? deriveMemberIpv6Address(network.ipv6Cidr, network.ipv4Cidr, ipv4Address) : null,
      publicKey: summary?.publicKey ?? null,
      status: 'waiting',
    });

    this.memberRules.assertTopology([...members, candidate]);

    const member = await this.membersRepository.save(candidate);

    await this.topology.syncNetwork(network.id);
    await this.history.record(
      network,
      options,
      'member.add',
      { memberId: member.id, kind: 'server', itemId: item.id },
      member.id,
    );
    await this.queue.triggerNetwork(network.id);
    await this.audit.record(network.userId, options, {
      resourceType: 'member',
      action: 'add',
      resourceId: member.id,
      networkId: network.id,
      subscriptionId: subscription.id,
      itemId: item.id,
    });

    return toMemberDto(member);
  }
}
