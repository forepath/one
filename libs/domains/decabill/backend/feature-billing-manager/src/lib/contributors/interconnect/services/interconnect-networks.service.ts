import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { ProvisioningStatus } from '../../../entities/subscription-item.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { OS_IMAGE_CONFIG_KEY } from '../../../utils/os-image.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  INTERCONNECT_ADDRESS_CONFLICT_CODE,
  INTERCONNECT_DEFAULT_SUBNET_METRIC,
  INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE,
  INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE,
  INTERCONNECT_ENDPOINT_INVALID_CODE,
  INTERCONNECT_ENDPOINT_UNREACHABLE_CODE,
  INTERCONNECT_FOREIGN_FRR_CONFIG_CODE,
  INTERCONNECT_HUB_REQUIRED_CODE,
  INTERCONNECT_IN_USE_CODE,
  INTERCONNECT_LIMIT_REACHED_CODE,
  INTERCONNECT_PEERING_LINK_READ_ONLY_CODE,
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_POOL_EXHAUSTED_CODE,
  MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER,
  type InterconnectMemberRole,
} from '../constants/interconnect.constants';
import {
  interconnectAsnRange,
  interconnectDynamicRoutingEnabled,
  interconnectIpv6UlaEnabled,
  interconnectMaxExternalMembersPerNetwork,
  interconnectMaxLinksPerMember,
  interconnectMaxMembersPerNetwork,
  interconnectMaxNetworksPerCustomer,
  interconnectMaxPeeringsPerNetwork,
  interconnectMaxSubnetsPerMember,
  interconnectNetworkPrefixLength,
  interconnectOverlayPoolV4,
  interconnectPeeringEnabled,
} from '../constants/interconnect.settings';
import type {
  InterconnectAdminNetworkListDto,
  InterconnectAdminNetworkQueryDto,
  InterconnectBgpPeerCreateDto,
  InterconnectBgpPeerDto,
  InterconnectBgpPeerUpdateDto,
  InterconnectChangeDto,
  InterconnectExternalConfigDto,
  InterconnectExternalMemberCreateDto,
  InterconnectExternalMemberResultDto,
  InterconnectJoinableServiceDto,
  InterconnectLimitsDto,
  InterconnectLinkDto,
  InterconnectLinkEndpointCandidatesDto,
  InterconnectLinkUpdateDto,
  InterconnectMemberDto,
  InterconnectMemberUpdateDto,
  InterconnectNetworkCreateDto,
  InterconnectNetworkDetailDto,
  InterconnectNetworkDto,
  InterconnectNetworkListDto,
  InterconnectNetworkUseDto,
  InterconnectNetworkUpdateDto,
  InterconnectPolicyDto,
  InterconnectPolicyReplaceDto,
  InterconnectPskRotateDto,
  InterconnectRoutingDto,
  InterconnectRoutingUpdateDto,
  InterconnectServerMemberCreateDto,
  InterconnectSubnetCreateDto,
  InterconnectSubnetDto,
  InterconnectSubnetUpdateDto,
} from '../dto/interconnect.dto';
import type { InterconnectBgpPeerEntity } from '../entities/interconnect-bgp-peer.entity';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { InterconnectPeeringEntity } from '../entities/interconnect-peering.entity';
import type {
  InterconnectSummaryEntity,
  InterconnectSummaryPrivateNetwork,
} from '../entities/interconnect-summary.entity';
import { InterconnectBgpPeersRepository } from '../repositories/interconnect-bgp-peers.repository';
import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from '../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { InterconnectUlaRepository } from '../repositories/interconnect-ula.repository';
import {
  allocateAsn,
  allocateMemberAddress,
  allocateNetworkCidr,
  allocateUlaNetwork,
  deriveMemberIpv6Address,
  generateUlaPrefix,
} from '../utils/interconnect-allocation.utils';
import { computeExternalPeerConfig, hostUnderlayPrefixes } from '../utils/interconnect-desired-state.utils';
import {
  toChangeDto,
  toLinkDto,
  type InterconnectLinkView,
  toMemberDto,
  toNetworkDto,
  toPolicyRuleDto,
  toSubnetDto,
} from '../utils/interconnect-dto.utils';
import {
  chooseUnderlay,
  externalMembersWithoutTransit,
  nextPskGeneration,
  rotatePskOnRebuild,
  underlayEndpointCandidates,
  type UnderlayEndpointInfo,
} from '../utils/interconnect-topology.utils';
import {
  cidrRange,
  findOverlayConflicts,
  isValidationError,
  normalizePolicyRules,
  overlappingPrefix,
  validateAnnouncedPrefix,
  validateAsn,
  validateBgpPassword,
  validateBgpPeerAddress,
  validateDescription,
  validateEndpointHost,
  validateListenPort,
  validateMemberName,
  validateMetric,
  validateMtu,
  validateNetworkName,
  validateOspfArea,
  validateOverlayCidr,
  validateWireguardKey,
  type ValidationResult,
} from '../utils/interconnect-validation.utils';
import { interconnectWarning, type InterconnectWarning } from '../utils/interconnect-warnings.utils';

import {
  InterconnectAccessService,
  findInterconnectRow,
  type InterconnectAccessOptions,
  type InterconnectCustomerState,
} from './interconnect-access.service';
import { InterconnectAuditService } from './interconnect-audit.service';
import { InterconnectEventsService } from './interconnect-events.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';
import { InterconnectTopologyService } from './interconnect-topology.service';
import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

/**
 * Networks of a customer and everything in them: members (own servers with Interconnect active, external WireGuard
 * devices), links (transport / underlay overrides, pre-shared keys), announced subnets, the ordered traffic policy,
 * routing (static / dynamic with OSPF, BGP neighbors, BFD), the external device configuration and the history. Every
 * change is database first (topology sync), then the affected servers are reconciled in the background.
 */
@Injectable()
export class InterconnectNetworksService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly bgpPeersRepository: InterconnectBgpPeersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly changesRepository: InterconnectChangesRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly ulaRepository: InterconnectUlaRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly reconciler: InterconnectReconcilerService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    @Optional() private readonly usesRepository?: InterconnectNetworkUsesRepository,
  ) {}

  // ---- networks ----

  limits(): InterconnectLimitsDto {
    return {
      maxNetworks: interconnectMaxNetworksPerCustomer(),
      maxMembersPerNetwork: interconnectMaxMembersPerNetwork(),
      maxExternalMembersPerNetwork: interconnectMaxExternalMembersPerNetwork(),
      maxLinksPerMember: interconnectMaxLinksPerMember(),
      maxSubnetsPerMember: interconnectMaxSubnetsPerMember(),
      maxPeeringsPerNetwork: interconnectMaxPeeringsPerNetwork(),
      dynamicRoutingEnabled: interconnectDynamicRoutingEnabled(),
      peeringEnabled: interconnectPeeringEnabled(),
    };
  }

  async listNetworks(options: InterconnectAccessOptions): Promise<InterconnectNetworkListDto> {
    const userId = requireUser(options);
    const networks = await this.networksRepository.findByUserId(userId);
    const state = await this.access.customerState(userId, options);

    return {
      items: await this.networkDtos(networks, state),
      total: networks.length,
      ...state,
      limits: this.limits(),
    };
  }

  async listAdminNetworks(query: InterconnectAdminNetworkQueryDto): Promise<InterconnectAdminNetworkListDto> {
    const page = await this.networksRepository.findPage({
      userId: query.userId,
      search: query.search,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
    });

    return { items: await this.networkDtos(page.rows, { readOnly: false, serviceRequired: false }), total: page.total };
  }

  /**
   * Services of a customer that can join a network (live subscription, server created, Interconnect active) with the
   * networks they are in already. Customers: their own; admins name the customer (the network owner).
   */
  async listJoinableServices(
    userId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectJoinableServiceDto[]> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
      userId,
      INTERCONNECT_MODULE_KEY,
    );

    if (items.length === 0) return [];

    const memberships = new Map<string, string[]>();

    for (const member of await this.membersRepository.findByItemIds(items.map((item) => item.id))) {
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

  async getNetwork(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectNetworkDetailDto> {
    const network = await this.access.network(networkId, options);
    const [members, links, subnets, peerings] = await Promise.all([
      this.membersRepository.findByNetworkId(network.id),
      this.networkLinks(network.id),
      this.subnetsRepository.findByNetworkId(network.id),
      this.peeringsRepository.findByNetworkId(network.id),
    ]);
    const state = await this.access.customerState(network.userId, options);
    const warnings: InterconnectWarning[] = [];

    if (externalMembersWithoutTransit(members)) {
      warnings.push(interconnectWarning('INTERCONNECT_EXTERNAL_WITHOUT_HUB'));
    }

    warnings.push(...(await this.topology.stalePinWarnings(links, members)));
    warnings.push(...(await this.subnetWarnings(members, subnets)));

    return {
      ...toNetworkDto(network, {
        members,
        links,
        peeringCount: peerings.filter((peering) => peering.status === 'active' || peering.status === 'pending').length,
        ...state,
      }),
      members: members.map(toMemberDto),
      links: links.map((link) => toLinkDto(link, linkView(network.id, members, peerings, options))),
      subnets: subnets.map(toSubnetDto),
      uses: await this.usesOf(network.id),
      warnings,
    };
  }

  async createNetwork(
    dto: InterconnectNetworkCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectNetworkDetailDto> {
    const userId = requireUser(options);

    await this.access.assertCanPrepare(userId, options);

    if ((await this.networksRepository.countByUserId(userId)) >= interconnectMaxNetworksPerCustomer()) {
      throw limitReached(`At most ${interconnectMaxNetworksPerCustomer()} networks are allowed`);
    }

    const name = unwrap(validateNetworkName(dto.name));

    if (await this.networksRepository.findByUserIdAndName(userId, name)) {
      throw new ConflictException('A network with this name exists already');
    }

    const description = unwrap(validateDescription(dto.description));
    const mtu = unwrap(validateMtu(dto.mtu));
    const existing = await this.networksRepository.findAllCidrs();
    let ipv4Cidr: string;

    if (dto.ipv4Cidr) {
      ipv4Cidr = unwrap(validateOverlayCidr(dto.ipv4Cidr, 'ipv4')).cidr;

      if (
        findOverlayConflicts(ipv4Cidr, { networks: existing.map((row) => ({ id: row.id, cidr: row.ipv4Cidr })) })
          .length > 0
      ) {
        throw new ConflictException({
          message: 'The range overlaps another network',
          code: INTERCONNECT_ADDRESS_CONFLICT_CODE,
        });
      }
    } else {
      const allocated = allocateNetworkCidr(
        interconnectOverlayPoolV4(),
        interconnectNetworkPrefixLength(),
        existing.map((row) => row.ipv4Cidr),
      );

      if (!allocated) {
        throw new ConflictException({
          message: 'The overlay pool is exhausted',
          code: INTERCONNECT_POOL_EXHAUSTED_CODE,
        });
      }

      ipv4Cidr = allocated;
    }

    let ipv6Cidr: string | null = null;

    if (dto.ipv6 ?? interconnectIpv6UlaEnabled()) {
      const ula = await this.ulaRepository.ensurePrefix(generateUlaPrefix());

      ipv6Cidr = allocateUlaNetwork(
        ula,
        existing.map((row) => row.ipv6Cidr),
      );
    }

    const network = await this.networksRepository.save(
      this.networksRepository.build({
        userId,
        name,
        description,
        ipv4Cidr,
        ipv6Cidr,
        mode: 'static',
        defaultTransport: dto.defaultTransport ?? 'wireguard',
        defaultPolicy: dto.defaultPolicy ?? 'allow',
        mtu,
      }),
    );

    await this.recordNetworkChange(network, options, 'network.create', { name });
    this.events.networkCreated(userId, { networkId: network.id, name: network.name });
    await this.audit.record(userId, options, {
      resourceType: 'network',
      action: 'create',
      resourceId: network.id,
      networkId: network.id,
    });

    return await this.getNetwork(network.id, options);
  }

  async updateNetwork(
    networkId: string,
    dto: InterconnectNetworkUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectNetworkDetailDto> {
    const network = await this.access.preparableNetwork(networkId, options);
    const changes: string[] = [];

    if (dto.name !== undefined) {
      const name = unwrap(validateNetworkName(dto.name));

      if (name !== network.name) {
        const clash = await this.networksRepository.findByUserIdAndName(network.userId, name);

        if (clash && clash.id !== network.id) throw new ConflictException('A network with this name exists already');

        network.name = name;
        changes.push('name');
      }
    }

    if (dto.description !== undefined) {
      network.description = unwrap(validateDescription(dto.description));
      changes.push('description');
    }

    const hostChange =
      (dto.defaultTransport !== undefined && dto.defaultTransport !== network.defaultTransport) ||
      (dto.defaultPolicy !== undefined && dto.defaultPolicy !== network.defaultPolicy) ||
      (dto.mtu !== undefined && dto.mtu !== network.mtu);

    if (dto.defaultTransport !== undefined) network.defaultTransport = dto.defaultTransport;

    if (dto.defaultPolicy !== undefined) network.defaultPolicy = dto.defaultPolicy;

    if (dto.mtu !== undefined) network.mtu = unwrap(validateMtu(dto.mtu));

    if (hostChange) changes.push('host');

    await this.networksRepository.save(network);

    if (hostChange) {
      await this.topology.syncNetwork(network.id);
      await this.reconciler.triggerNetwork(network.id);
    }

    await this.recordNetworkChange(network, options, 'network.update', { changes });
    this.events.networkUpdated(network.userId, { networkId: network.id, name: network.name, changes });
    await this.audit.record(network.userId, options, {
      resourceType: 'network',
      action: 'update',
      resourceId: network.id,
      networkId: network.id,
    });

    return await this.getNetwork(network.id, options);
  }

  async deleteNetwork(networkId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.preparableNetwork(networkId, options, 'delete');
    const members = await this.membersRepository.findByNetworkId(network.id);

    for (const member of members) await this.access.assertMemberHostWritable(member, options);

    await this.assertNotInUse(network.id);

    const itemIds = await this.reconciler.itemIdsOfNetworks([network.id]);
    const peerings = await this.peeringsRepository.findByNetworkId(network.id);

    for (const peering of peerings) {
      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked')) {
        await this.linksRepository.deleteByPeeringId(peering.id);
      }
    }

    await this.networksRepository.deleteById(network.id);
    this.reconciler.trigger(itemIds);
    this.events.networkDeleted(network.userId, { networkId: network.id, name: network.name });
    await this.audit.record(network.userId, options, {
      resourceType: 'network',
      action: 'delete',
      resourceId: network.id,
      networkId: network.id,
    });
  }

  // ---- members ----

  async addServerMember(
    networkId: string,
    dto: InterconnectServerMemberCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectMemberDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const subscription = await this.subscriptionsRepository.findById(dto.subscriptionId);

    // Only the network owner's own services (admins too: cross-customer meshes go through peering).
    if (
      !subscription ||
      subscription.userId !== network.userId ||
      !isLiveAccessibleSubscriptionStatus(subscription.status)
    ) {
      throw new NotFoundException(`Subscription item ${dto.itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(dto.itemId, dto.subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${dto.itemId} not found`);
    }

    if (!findInterconnectRow(await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscription.id))) {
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

    const members = await this.membersRepository.findByNetworkId(network.id);

    if (members.length >= interconnectMaxMembersPerNetwork()) {
      throw limitReached(`At most ${interconnectMaxMembersPerNetwork()} members per network`);
    }

    if (network.mode === 'dynamic') await this.assertSingleDynamicNetwork(item.id, network.id);

    const role: InterconnectMemberRole = dto.role ?? 'member';
    const name = unwrap(
      validateMemberName(dto.name?.trim() || item.hostname?.trim() || item.displayName?.trim() || 'server'),
    );
    const ipv4Address = this.allocateAddress(network, members);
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

    this.assertTopology([...members, candidate]);

    const member = await this.membersRepository.save(candidate);

    await this.topology.syncNetwork(network.id);
    await this.recordNetworkChange(
      network,
      options,
      'member.add',
      { memberId: member.id, kind: 'server', itemId: item.id },
      member.id,
    );
    await this.reconciler.triggerNetwork(network.id);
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

  async addExternalMember(
    networkId: string,
    dto: InterconnectExternalMemberCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectExternalMemberResultDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const members = await this.membersRepository.findByNetworkId(network.id);

    if (members.length >= interconnectMaxMembersPerNetwork()) {
      throw limitReached(`At most ${interconnectMaxMembersPerNetwork()} members per network`);
    }

    if (members.filter((member) => member.kind === 'external').length >= interconnectMaxExternalMembersPerNetwork()) {
      throw limitReached(`At most ${interconnectMaxExternalMembersPerNetwork()} external members per network`);
    }

    const publicKey = unwrap(validateWireguardKey(dto.publicKey));

    if (members.some((member) => member.publicKey === publicKey)) {
      throw new ConflictException('This public key is used by another member');
    }

    const presharedKey = dto.pskEnabled ? unwrap(validateWireguardKey(dto.presharedKey ?? '')) : null;
    const ipv4Address = this.allocateAddress(network, members);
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

    this.assertTopology([...members, candidate]);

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

    await this.recordNetworkChange(
      network,
      options,
      'member.add',
      { memberId: member.id, kind: 'external' },
      member.id,
    );
    await this.reconciler.triggerNetwork(network.id);
    this.events.memberJoined(network.userId, { networkId: network.id, memberId: member.id, kind: 'external' });
    await this.audit.record(network.userId, options, {
      resourceType: 'member',
      action: 'add',
      resourceId: member.id,
      networkId: network.id,
    });

    return { member: toMemberDto(member), config: await this.externalConfig(network, member.id) };
  }

  async updateMember(
    networkId: string,
    memberId: string,
    dto: InterconnectMemberUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectMemberDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.requireMember(network.id, memberId);

    await this.access.assertMemberHostWritable(member, options);

    if (dto.name !== undefined) member.name = unwrap(validateMemberName(dto.name));

    const roleChanged = dto.role !== undefined && dto.role !== member.role;

    if (roleChanged) {
      if (member.kind === 'external' && dto.role !== 'member') {
        throw new BadRequestException('External members are always plain members');
      }

      const members = await this.membersRepository.findByNetworkId(network.id);
      const next = members.map((entry) =>
        entry.id === member.id ? { ...entry, role: dto.role as InterconnectMemberRole } : entry,
      );

      if (externalMembersWithoutTransit(next)) {
        throw new ConflictException({
          message: 'External members need a hub or gateway server in the network',
          code: INTERCONNECT_HUB_REQUIRED_CODE,
        });
      }

      this.assertTopology(next);

      if (member.role === 'gateway' && dto.role !== 'gateway') {
        if ((await this.subnetsRepository.countByMemberId(member.id)) > 0) {
          throw new ConflictException('Remove the subnets this gateway announces first');
        }

        await this.revokePeeringsOfGateway(member.id, options);
      }

      member.role = dto.role as InterconnectMemberRole;
    }

    await this.membersRepository.save(member);

    if (roleChanged) {
      await this.topology.syncNetwork(network.id);
      await this.reconciler.triggerNetwork(network.id);
    }

    await this.recordNetworkChange(
      network,
      options,
      'member.update',
      { memberId: member.id, role: member.role },
      member.id,
    );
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
    const member = await this.requireMember(network.id, memberId);

    await this.access.assertMemberHostWritable(member, options);
    await this.assertNotInUse(network.id, member.id);

    const members = await this.membersRepository.findByNetworkId(network.id);
    const remaining = members.filter((entry) => entry.id !== member.id);

    if (externalMembersWithoutTransit(remaining)) {
      throw new ConflictException({
        message: 'Remove the external members first: they need a hub or gateway server',
        code: INTERCONNECT_HUB_REQUIRED_CODE,
      });
    }

    const itemIds = await this.reconciler.itemIdsOfNetworks([network.id]);

    await this.revokePeeringsOfGateway(member.id, options);
    await this.removeMemberRows(network, member);
    this.reconciler.trigger(itemIds);
    await this.recordNetworkChange(network, options, 'member.remove', { memberId: member.id, kind: member.kind });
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
    const members = await this.membersRepository.findByItemId(itemId);

    if (members.length === 0) return [];

    const networkIds = [...new Set(members.map((member) => member.networkId))];
    const networks = new Map(
      (await this.networksRepository.findByIds(networkIds)).map((network) => [network.id, network]),
    );
    const itemIds = await this.reconciler.itemIdsOfNetworks(networkIds);
    const system: InterconnectAccessOptions = { asAdmin: true };

    for (const member of members) {
      const network = networks.get(member.networkId);

      if (!network) continue;

      await this.revokePeeringsOfGateway(member.id, system);
      await this.removeMemberRows(network, member);
      await this.recordNetworkChange(network, system, 'member.remove', { memberId: member.id, kind: 'server', reason });
    }

    return itemIds.filter((id) => id !== itemId);
  }

  /** Database part of a member leaving (links, subnets and BGP peers cascade; policy rules referring to it go). */
  async removeMemberRows(network: InterconnectNetworkEntity, member: InterconnectMemberEntity): Promise<void> {
    const links = await this.linksRepository.findByMemberIds([member.id]);

    for (const link of links) this.secrets.dropPsk(link.id);

    const subnets = await this.subnetsRepository.findByMemberId(member.id);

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

  async getExternalConfig(
    networkId: string,
    memberId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectExternalConfigDto> {
    const network = await this.access.network(networkId, options);
    const member = await this.requireMember(network.id, memberId);

    if (member.kind !== 'external') throw new BadRequestException('Only external members have a device configuration');

    return await this.externalConfig(network, member.id);
  }

  /** Private subnets the Network Manager detected on a member's server (candidates for `detected` subnets). */
  async listSubnetCandidates(
    networkId: string,
    memberId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectSummaryPrivateNetwork[]> {
    const network = await this.access.network(networkId, options);
    const member = await this.requireMember(network.id, memberId);

    if (member.kind !== 'server' || !member.itemId) return [];

    return (await this.summariesRepository.findByItemId(member.itemId))?.privateNetworks ?? [];
  }

  // ---- links ----

  async listLinks(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectLinkDto[]> {
    const network = await this.access.network(networkId, options);
    const [links, members, peerings] = await Promise.all([
      this.networkLinks(network.id),
      this.membersRepository.findByNetworkId(network.id),
      this.peeringsRepository.findByNetworkId(network.id),
    ]);
    const view = linkView(network.id, members, peerings, options);

    return links.map((link) => toLinkDto(link, view));
  }

  async updateLink(
    networkId: string,
    linkId: string,
    dto: InterconnectLinkUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const link = await this.requireLink(network.id, linkId);

    this.assertLinkWritable(network, link, options);

    const [a, b] = await this.linkMembers(link.memberAId, link.memberBId);

    await this.access.assertMemberHostWritable(a, options);
    await this.access.assertMemberHostWritable(b, options);

    const rebuildBefore = linkRebuildKey(link);
    const pskBefore = link.pskGeneration;
    const pinsChanged = dto.endpointA !== undefined || dto.endpointB !== undefined;
    const pins = {
      a: dto.endpointA !== undefined ? dto.endpointA || null : (link.endpointPinA ?? null),
      b: dto.endpointB !== undefined ? dto.endpointB || null : (link.endpointPinB ?? null),
    };
    const endpoints = pinsChanged || dto.underlay === 'private' ? await this.topology.endpointInfos([a, b]) : null;

    if (dto.transport !== undefined) {
      if (
        dto.transport !== null &&
        dto.transport !== 'wireguard' &&
        (a.kind === 'external' || b.kind === 'external' || link.peeringId)
      ) {
        throw new BadRequestException('External devices and peerings use WireGuard');
      }

      link.transportPinned = dto.transport !== null;

      if (dto.transport !== null) link.transport = dto.transport;
    }

    if (pinsChanged && endpoints) {
      this.applyEndpointPins(network, link, [a, b], endpoints, dto, pins, options);
    }

    // Pinned endpoints override the underlay pin (the underlay follows from the pinned addresses).
    if (dto.underlay !== undefined && !link.endpointPinA && !link.endpointPinB) {
      if (dto.underlay === 'private') {
        const choice = chooseUnderlay(
          endpoints?.get(a.id) ?? { kind: a.kind },
          endpoints?.get(b.id) ?? { kind: b.kind },
        );

        if (choice?.underlay !== 'private') {
          throw new BadRequestException('The two servers share no private network');
        }
      }

      link.underlayPinned = dto.underlay !== null;

      if (dto.underlay !== null) link.underlay = dto.underlay;
    }

    if (dto.pskEnabled !== undefined && dto.pskEnabled !== link.pskEnabled) {
      if (dto.pskEnabled && (a.kind === 'external' || b.kind === 'external')) {
        throw new BadRequestException('Rotate the pre-shared key with the external device to enable it');
      }

      link.pskEnabled = dto.pskEnabled;

      if (dto.pskEnabled) link.pskGeneration = nextPskGeneration(link);
    }

    // Rebuilding a link (new transport, underlay or endpoints) rotates its pre-shared key.
    if (linkRebuildKey(link) !== rebuildBefore && link.pskGeneration === pskBefore) {
      rotatePskOnRebuild(link, a.kind, b.kind);
    }

    await this.linksRepository.save(link);
    // Re-allocates ports / VNI / GRE key for a new transport and re-chooses the underlay.
    await this.topology.refreshLinksOf([link.memberAId]);
    this.reconciler.trigger([a.itemId, b.itemId].filter((id): id is string => !!id));
    await this.recordNetworkChange(network, options, 'link.update', {
      linkId: link.id,
      transport: link.transport,
      underlay: link.underlay,
      pskEnabled: link.pskEnabled,
      ...(pinsChanged ? { endpointPinA: link.endpointPinA, endpointPinB: link.endpointPinB } : {}),
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'link',
      action: 'update',
      resourceId: link.id,
      networkId: network.id,
    });

    return await this.linkDtoFor(network, (await this.linksRepository.findById(link.id)) ?? link, options);
  }

  /**
   * Underlay addresses each end of a link can be pinned to (cached host state: public addresses from the summary or the
   * provider snapshot, addresses in detected private networks; no host call). External devices and the other
   * customer's end of a peering link have none.
   */
  async listEndpointCandidates(
    networkId: string,
    linkId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkEndpointCandidatesDto> {
    const network = await this.access.network(networkId, options);
    const link = await this.requireLink(network.id, linkId);
    const [a, b] = await this.linkMembers(link.memberAId, link.memberBId);
    const visible = [a, b].filter(
      (member) => member.kind === 'server' && this.ownsLinkEnd(network, link, member, options),
    );
    const endpoints = await this.topology.endpointInfos(visible);
    const list = (member: InterconnectMemberEntity) => {
      const info = visible.includes(member) ? endpoints.get(member.id) : undefined;

      return info
        ? underlayEndpointCandidates(info).map((candidate) => ({
            address: candidate.address,
            family: candidate.family,
            kind: candidate.kind,
            interface: candidate.interface,
            cidr: candidate.cidr,
          }))
        : [];
    };

    return { a: list(a), b: list(b) };
  }

  /** New pre-shared key for both ends (transit only). External ends need the key from the browser. */
  async rotatePsk(
    networkId: string,
    linkId: string,
    dto: InterconnectPskRotateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const link = await this.requireLink(network.id, linkId);

    this.assertLinkWritable(network, link, options);

    const [a, b] = await this.linkMembers(link.memberAId, link.memberBId);

    await this.access.assertMemberHostWritable(a, options);
    await this.access.assertMemberHostWritable(b, options);

    if (link.transport !== 'wireguard') throw new BadRequestException('Pre-shared keys need WireGuard');

    const external = a.kind === 'external' || b.kind === 'external';
    const provided = dto.presharedKey ? unwrap(validateWireguardKey(dto.presharedKey)) : null;

    if (external && !provided) throw new BadRequestException('presharedKey is required for external devices');

    link.pskEnabled = true;
    link.pskGeneration = nextPskGeneration(link);
    await this.linksRepository.save(link);
    this.secrets.dropPsk(link.id);

    if (provided) {
      this.secrets.putPsk(link.id, link.pskGeneration, provided);

      // The device end applies the key itself (it is in the browser's configuration).
      if (a.kind === 'external') await this.linksRepository.markPskApplied(link.id, 'a', link.pskGeneration);

      if (b.kind === 'external') await this.linksRepository.markPskApplied(link.id, 'b', link.pskGeneration);
    }

    this.reconciler.trigger([a.itemId, b.itemId].filter((id): id is string => !!id));
    await this.recordNetworkChange(network, options, 'link.psk_rotate', {
      linkId: link.id,
      generation: link.pskGeneration,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'link',
      action: 'rotate_psk',
      resourceId: link.id,
      networkId: network.id,
    });

    return await this.linkDtoFor(network, link, options);
  }

  // ---- subnets ----

  async listSubnets(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectSubnetDto[]> {
    const network = await this.access.network(networkId, options);

    return (await this.subnetsRepository.findByNetworkId(network.id)).map(toSubnetDto);
  }

  async createSubnet(
    networkId: string,
    dto: InterconnectSubnetCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectSubnetDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.requireMember(network.id, dto.memberId);

    await this.access.assertMemberHostWritable(member, options);

    const external = member.kind === 'external';

    if (!external && member.role !== 'gateway') {
      throw new BadRequestException('Only gateway servers and external devices announce subnets');
    }

    if ((await this.subnetsRepository.countByMemberId(member.id)) >= interconnectMaxSubnetsPerMember()) {
      throw limitReached(`At most ${interconnectMaxSubnetsPerMember()} subnets per member`);
    }

    const networks = await this.networksRepository.findByUserId(network.userId);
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

    const announced = await this.subnetsRepository.findByNetworkId(network.id);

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

    await this.reconciler.triggerNetwork(network.id);
    await this.recordNetworkChange(network, options, 'subnet.create', {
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
    await this.reconciler.triggerNetwork(network.id);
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
    await this.reconciler.triggerNetwork(network.id);
    await this.recordNetworkChange(network, options, 'subnet.delete', { subnetId: subnet.id, cidr: subnet.cidr });
    await this.audit.record(network.userId, options, {
      resourceType: 'subnet',
      action: 'delete',
      resourceId: subnet.id,
      networkId: network.id,
    });
  }

  // ---- policy ----

  async getPolicy(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectPolicyDto> {
    const network = await this.access.network(networkId, options);

    return {
      defaultPolicy: network.defaultPolicy,
      uses: await this.usesOf(network.id),
      rules: (await this.policyRulesRepository.findByNetworkId(network.id)).map(toPolicyRuleDto),
    };
  }

  async replacePolicy(
    networkId: string,
    dto: InterconnectPolicyReplaceDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPolicyDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const [members, subnets] = await Promise.all([
      this.membersRepository.findByNetworkId(network.id),
      this.subnetsRepository.findByNetworkId(network.id),
    ]);
    const rules = unwrap(
      normalizePolicyRules(dto.rules, {
        memberIds: new Set(members.map((member) => member.id)),
        subnetIds: new Set(subnets.map((subnet) => subnet.id)),
      }),
    );

    if (dto.defaultPolicy !== undefined && dto.defaultPolicy !== network.defaultPolicy) {
      network.defaultPolicy = dto.defaultPolicy;
      await this.networksRepository.save(network);
    }

    await this.policyRulesRepository.replaceForNetwork(network.id, rules);
    await this.reconciler.triggerNetwork(network.id);
    await this.recordNetworkChange(network, options, 'policy.replace', {
      rules: rules.length,
      defaultPolicy: network.defaultPolicy,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'policy',
      action: 'replace',
      resourceId: network.id,
      networkId: network.id,
    });

    return await this.getPolicy(network.id, options);
  }

  // ---- routing ----

  async getRouting(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectRoutingDto> {
    const network = await this.access.network(networkId, options);

    return {
      mode: network.mode,
      asn: network.asn,
      ospfArea: network.ospfArea,
      bfd: network.bfd,
      dynamicRoutingEnabled: interconnectDynamicRoutingEnabled(),
      bgpPeers: (await this.bgpPeersRepository.findByNetworkId(network.id)).map(toBgpPeerDto),
    };
  }

  async updateRouting(
    networkId: string,
    dto: InterconnectRoutingUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectRoutingDto> {
    const network = await this.access.writableNetwork(networkId, options);

    if (dto.mode === 'dynamic' && network.mode !== 'dynamic') {
      if (!interconnectDynamicRoutingEnabled()) {
        throw new ConflictException({
          message: 'Dynamic routing is not available',
          code: INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE,
        });
      }

      const members = (await this.membersRepository.findByNetworkId(network.id)).filter((member) => member.itemId);

      for (const member of members) {
        await this.access.assertMemberHostWritable(member, options);
        await this.assertSingleDynamicNetwork(member.itemId as string, network.id);
      }

      const summaries = await this.summariesRepository.findByItemIds(members.map((member) => member.itemId as string));

      if (summaries.some((summary) => summary.frrForeign)) {
        throw new ConflictException({
          message: 'A server of the network has an FRR configuration that Decabill did not write',
          code: INTERCONNECT_FOREIGN_FRR_CONFIG_CODE,
        });
      }

      if (network.asn === null) {
        const asn = allocateAsn(interconnectAsnRange(), await this.networksRepository.findUsedAsns());

        if (asn === null)
          throw new ConflictException({ message: 'No private ASN is free', code: INTERCONNECT_POOL_EXHAUSTED_CODE });

        network.asn = unwrap(validateAsn(asn));
      }
    }

    if (dto.mode !== undefined) network.mode = dto.mode;

    if (dto.ospfArea !== undefined) network.ospfArea = unwrap(validateOspfArea(dto.ospfArea));

    if (dto.bfd !== undefined) network.bfd = dto.bfd;

    await this.networksRepository.save(network);
    await this.reconciler.triggerNetwork(network.id);
    await this.recordNetworkChange(network, options, 'routing.update', {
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

  async createBgpPeer(
    networkId: string,
    dto: InterconnectBgpPeerCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectBgpPeerDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.requireMember(network.id, dto.memberId);

    await this.access.assertMemberHostWritable(member, options);

    if (member.kind !== 'server' || member.role !== 'gateway') {
      throw new BadRequestException('BGP neighbors belong to gateway servers');
    }

    if ((await this.bgpPeersRepository.countByMemberId(member.id)) >= MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER) {
      throw limitReached(`At most ${MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER} BGP neighbors per gateway`);
    }

    const address = unwrap(validateBgpPeerAddress(dto.peerAddress)).address;
    const password = unwrap(validateBgpPassword(dto.password));
    const peers = await this.bgpPeersRepository.findByNetworkId(network.id);

    if (peers.some((peer) => peer.memberId === member.id && peer.peerAddress === address)) {
      throw new ConflictException('The gateway has this BGP neighbor already');
    }

    const peer = await this.bgpPeersRepository.save(
      this.bgpPeersRepository.build({
        networkId: network.id,
        memberId: member.id,
        peerAddress: address,
        peerAsn: unwrap(validateAsn(dto.peerAsn, { min: 1, max: 4_294_967_294 })),
        passwordSet: !!password,
        bfd: !!dto.bfd,
        description: unwrap(validateDescription(dto.description ?? '', 64)),
      }),
    );

    if (password) this.secrets.putBgpPassword(peer.id, password);

    this.triggerMember(member);
    await this.recordNetworkChange(network, options, 'bgp_peer.create', { bgpPeerId: peer.id, peerAddress: address });
    await this.audit.record(network.userId, options, {
      resourceType: 'bgp_peer',
      action: 'create',
      resourceId: peer.id,
      networkId: network.id,
    });

    return toBgpPeerDto(peer);
  }

  async updateBgpPeer(
    networkId: string,
    peerId: string,
    dto: InterconnectBgpPeerUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectBgpPeerDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const peer = await this.bgpPeersRepository.findByIdAndNetworkId(peerId, network.id);

    if (!peer) throw new NotFoundException('BGP neighbor not found');

    const member = await this.requireMember(network.id, peer.memberId);

    await this.access.assertMemberHostWritable(member, options);

    if (dto.bfd !== undefined) peer.bfd = dto.bfd;

    if (dto.description !== undefined) peer.description = unwrap(validateDescription(dto.description, 64));

    if (dto.password !== undefined) {
      const password = unwrap(validateBgpPassword(dto.password));

      peer.passwordSet = !!password;

      if (password) this.secrets.putBgpPassword(peer.id, password);
      else this.secrets.dropBgpPassword(peer.id);
    }

    await this.bgpPeersRepository.save(peer);
    this.triggerMember(member);
    await this.audit.record(network.userId, options, {
      resourceType: 'bgp_peer',
      action: 'update',
      resourceId: peer.id,
      networkId: network.id,
    });

    return toBgpPeerDto(peer);
  }

  async deleteBgpPeer(networkId: string, peerId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.writableNetwork(networkId, options);
    const peer = await this.bgpPeersRepository.findByIdAndNetworkId(peerId, network.id);

    if (!peer) throw new NotFoundException('BGP neighbor not found');

    const member = await this.membersRepository.findById(peer.memberId);

    await this.bgpPeersRepository.deleteById(peer.id);
    this.secrets.dropBgpPassword(peer.id);

    if (member) this.triggerMember(member);

    await this.recordNetworkChange(network, options, 'bgp_peer.delete', { bgpPeerId: peer.id });
    await this.audit.record(network.userId, options, {
      resourceType: 'bgp_peer',
      action: 'delete',
      resourceId: peer.id,
      networkId: network.id,
    });
  }

  // ---- history ----

  async listHistory(
    networkId: string,
    options: InterconnectAccessOptions,
    limit = 50,
  ): Promise<InterconnectChangeDto[]> {
    const network = await this.access.network(networkId, options);

    return (await this.changesRepository.findRecentByNetworkId(network.id, limit)).map(toChangeDto);
  }

  // ---- helpers ----

  private async networkDtos(
    networks: readonly InterconnectNetworkEntity[],
    state: InterconnectCustomerState,
  ): Promise<InterconnectNetworkDto[]> {
    const ids = networks.map((network) => network.id);
    const [members, links] = await Promise.all([
      this.membersRepository.findByNetworkIds(ids),
      this.linksRepository.findByNetworkIds(ids),
    ]);
    const result: InterconnectNetworkDto[] = [];

    for (const network of networks) {
      const peerings = await this.peeringsRepository.findByNetworkId(network.id);

      result.push(
        toNetworkDto(network, {
          members,
          links,
          peeringCount: peerings.filter((peering) => peering.status === 'active' || peering.status === 'pending')
            .length,
          ...state,
        }),
      );
    }

    return result;
  }

  /** Mesh links of the network plus peering links ending in its gateways. */
  private async networkLinks(networkId: string) {
    const members = await this.membersRepository.findByNetworkId(networkId);
    const [own, touching] = await Promise.all([
      this.linksRepository.findByNetworkId(networkId),
      this.linksRepository.findByMemberIds(members.map((member) => member.id)),
    ]);

    return [...new Map([...own, ...touching].map((link) => [link.id, link])).values()];
  }

  private async externalConfig(
    network: InterconnectNetworkEntity,
    memberId: string,
  ): Promise<InterconnectExternalConfigDto> {
    const [members, links, subnets] = await Promise.all([
      this.membersRepository.findByNetworkId(network.id),
      this.linksRepository.findByNetworkId(network.id),
      this.subnetsRepository.findByNetworkId(network.id),
    ]);
    const config = computeExternalPeerConfig({ memberId, networks: [network], members, links, subnets });

    if (!config) throw new NotFoundException('Member not found');

    return { memberId, networkId: network.id, ...config };
  }

  private allocateAddress(network: InterconnectNetworkEntity, members: readonly InterconnectMemberEntity[]): string {
    const address = allocateMemberAddress(
      network.ipv4Cidr,
      members.map((member) => member.ipv4Address),
    );

    if (!address) {
      throw new ConflictException({
        message: 'The network has no free address',
        code: INTERCONNECT_POOL_EXHAUSTED_CODE,
      });
    }

    return address;
  }

  /** Links per member stay within the setting (full mesh grows quadratically). */
  private assertTopology(members: readonly InterconnectMemberEntity[]): void {
    const max = interconnectMaxLinksPerMember();
    const counts = new Map<string, number>();

    for (const pair of this.topology.desiredPairs(members)) {
      counts.set(pair.memberAId, (counts.get(pair.memberAId) ?? 0) + 1);
      counts.set(pair.memberBId, (counts.get(pair.memberBId) ?? 0) + 1);
    }

    if ([...counts.values()].some((count) => count > max)) {
      throw limitReached(`At most ${max} links per member: use hubs for larger networks`);
    }
  }

  /** One network with dynamic routing per server (one FRR configuration per host). */
  private async assertSingleDynamicNetwork(itemId: string, networkId: string): Promise<void> {
    const memberships = (await this.membersRepository.findByItemId(itemId)).filter(
      (member) => member.networkId !== networkId,
    );

    if (memberships.length === 0) return;

    const networks = await this.networksRepository.findByIds(memberships.map((member) => member.networkId));

    if (networks.some((network) => network.mode === 'dynamic')) {
      throw new ConflictException({
        message: 'A server can be in only one network with dynamic routing',
        code: INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE,
      });
    }
  }

  private async revokePeeringsOfGateway(memberId: string, options: InterconnectAccessOptions): Promise<void> {
    const member = await this.membersRepository.findById(memberId);

    if (!member) return;

    for (const peering of await this.peeringsRepository.findByNetworkId(member.networkId)) {
      if (peering.gatewayAMemberId !== memberId && peering.gatewayBMemberId !== memberId) continue;

      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked')) {
        const itemIds = await this.reconciler.itemIdsOfNetworks(
          [peering.networkAId, peering.networkBId].filter((id): id is string => !!id),
        );

        await this.linksRepository.deleteByPeeringId(peering.id);
        this.reconciler.trigger(itemIds);

        const networks = await this.networksRepository.findByIds(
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

  /** Subnet problems the servers of the network reported at their last reconcile (once per subnet and problem). */
  private async subnetWarnings(
    members: readonly InterconnectMemberEntity[],
    subnets: readonly { id: string }[],
  ): Promise<InterconnectWarning[]> {
    if (subnets.length === 0) return [];

    const ids = new Set(subnets.map((subnet) => subnet.id));
    const result = new Map<string, InterconnectWarning>();

    for (const member of members) {
      const summary = member.itemId ? await this.summariesRepository.findByItemId(member.itemId) : null;

      for (const warning of summary?.hostWarnings ?? []) {
        const subnetId = String(warning.params?.['subnetId'] ?? '');

        if (ids.has(subnetId)) result.set(`${warning.code} ${subnetId}`, warning);
      }
    }

    return [...result.values()];
  }

  private async requireMember(networkId: string, memberId: string): Promise<InterconnectMemberEntity> {
    const member = await this.membersRepository.findByIdAndNetworkId(memberId, networkId);

    if (!member) throw new NotFoundException('Member not found');

    return member;
  }

  /** Networks the servers of a network must keep reaching outside the mesh, plus the endpoints of a device's links. */
  private async serversUnderlay(networkId: string, device: InterconnectMemberEntity): Promise<string[]> {
    const [members, links] = await Promise.all([
      this.membersRepository.findByNetworkId(networkId),
      this.linksRepository.findByMemberIds([device.id]),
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
      const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(
        member.itemId,
        member.subscriptionId,
      );
      const publicIp = item?.serverInfoSnapshot?.['publicIp'];

      if (typeof publicIp === 'string' && cidrRange(publicIp.trim())) prefixes.push(publicIp.trim());
    }

    return prefixes.filter((cidr) => !!cidrRange(cidr));
  }

  /**
   * Peering links are managed by the inviting side (network A, where the link belongs) and administrators: the
   * accepting side cannot rebuild it, rotate its key or turn the pre-shared key off.
   */
  private assertLinkWritable(
    network: InterconnectNetworkEntity,
    link: InterconnectLinkEntity,
    options: InterconnectAccessOptions,
  ): void {
    if (!link.peeringId || options.asAdmin || link.networkId === network.id) return;

    throw new ForbiddenException({
      message: 'The peering link is managed by the network that created the invitation',
      code: INTERCONNECT_PEERING_LINK_READ_ONLY_CODE,
    });
  }

  /**
   * Endpoint pins of a link update: only server ends, only addresses detected on that server, only the viewer's own end
   * of a peering link (administrators: both ends); the resulting endpoints must reach each other (same family, same
   * private network for a single private pin), else 409 `INTERCONNECT_ENDPOINT_UNREACHABLE`.
   */
  private applyEndpointPins(
    network: InterconnectNetworkEntity,
    link: InterconnectLinkEntity,
    [a, b]: [InterconnectMemberEntity, InterconnectMemberEntity],
    endpoints: ReadonlyMap<string, UnderlayEndpointInfo>,
    dto: InterconnectLinkUpdateDto,
    pins: { a: string | null; b: string | null },
    options: InterconnectAccessOptions,
  ): void {
    const infoA = endpoints.get(a.id) ?? { kind: a.kind };
    const infoB = endpoints.get(b.id) ?? { kind: b.kind };

    for (const [requested, member, info, pin] of [
      [dto.endpointA, a, infoA, pins.a],
      [dto.endpointB, b, infoB, pins.b],
    ] as const) {
      if (requested === undefined) continue;

      if (!this.ownsLinkEnd(network, link, member, options)) {
        throw new ForbiddenException({
          message: 'The other end of a peering link belongs to the other network',
          code: INTERCONNECT_PEERING_LINK_READ_ONLY_CODE,
        });
      }

      if (pin === null) continue;

      if (member.kind !== 'server') {
        throw new BadRequestException({
          message: 'External devices use their own endpoint',
          code: INTERCONNECT_ENDPOINT_INVALID_CODE,
        });
      }

      if (!underlayEndpointCandidates(info).some((candidate) => candidate.address === pin)) {
        throw new BadRequestException({
          message: `${pin} is not an address detected on the server`,
          code: INTERCONNECT_ENDPOINT_INVALID_CODE,
        });
      }
    }

    link.endpointPinA = pins.a;
    link.endpointPinB = pins.b;

    if (!pins.a && !pins.b) return;

    const choice = chooseUnderlay(infoA, infoB, { pins });

    if (!choice) {
      throw new ConflictException({
        message: 'The link ends cannot reach each other over the selected endpoints',
        code: INTERCONNECT_ENDPOINT_UNREACHABLE_CODE,
      });
    }

    link.underlayPinned = false;
    link.underlay = choice.underlay;
    link.endpointA = choice.endpointA;
    link.endpointB = choice.endpointB;
  }

  /** Customers own only their network's end of a peering link; administrators and mesh links: every end. */
  private ownsLinkEnd(
    network: InterconnectNetworkEntity,
    link: InterconnectLinkEntity,
    member: InterconnectMemberEntity,
    options: InterconnectAccessOptions,
  ): boolean {
    return !link.peeringId || !!options.asAdmin || member.networkId === network.id;
  }

  private async linkDtoFor(
    network: InterconnectNetworkEntity,
    link: InterconnectLinkEntity,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkDto> {
    if (!link.peeringId || options.asAdmin) return toLinkDto(link);

    const [members, peerings] = await Promise.all([
      this.membersRepository.findByNetworkId(network.id),
      this.peeringsRepository.findByNetworkId(network.id),
    ]);

    return toLinkDto(link, linkView(network.id, members, peerings, options));
  }

  private async requireLink(networkId: string, linkId: string) {
    const link = await this.linksRepository.findById(linkId);

    if (!link) throw new NotFoundException('Link not found');

    if (link.networkId !== networkId) {
      // Peering links belong to network A; network B reaches them through its gateway.
      const members = await this.membersRepository.findByIds([link.memberAId, link.memberBId]);

      if (!members.some((member) => member.networkId === networkId)) throw new NotFoundException('Link not found');
    }

    return link;
  }

  private async linkMembers(aId: string, bId: string): Promise<[InterconnectMemberEntity, InterconnectMemberEntity]> {
    const members = await this.membersRepository.findByIds([aId, bId]);
    const a = members.find((member) => member.id === aId);
    const b = members.find((member) => member.id === bId);

    if (!a || !b) throw new NotFoundException('Link not found');

    return [a, b];
  }

  private async usesOf(networkId: string): Promise<InterconnectNetworkUseDto[]> {
    return ((await this.usesRepository?.findByNetworkIds([networkId])) ?? []).map((use) => ({
      module: use.moduleKey,
      label: use.label,
      memberIds: use.memberIds,
      ports: use.ports.map(
        (port) =>
          `${port.portFrom === port.portTo ? port.portFrom : `${port.portFrom}-${port.portTo}`}/${port.protocol}`,
      ),
    }));
  }

  /** Refuses deleting a network, or removing a member, that another add-on uses. */
  private async assertNotInUse(networkId: string, memberId?: string): Promise<void> {
    const use = (await this.usesOf(networkId)).find((entry) => !memberId || entry.memberIds.includes(memberId));

    if (use) {
      throw new ConflictException({
        message: `${memberId ? 'The server' : 'The network'} is used by ${use.label}`,
        code: INTERCONNECT_IN_USE_CODE,
        usedBy: use.label,
      });
    }
  }

  private triggerMember(member: InterconnectMemberEntity): void {
    if (member.itemId) this.reconciler.trigger([member.itemId]);
  }

  private async recordNetworkChange(
    network: InterconnectNetworkEntity,
    options: InterconnectAccessOptions,
    kind: string,
    details: Record<string, unknown>,
    memberId: string | null = null,
  ): Promise<void> {
    await this.changesRepository.create({
      networkId: network.id,
      memberId,
      kind,
      details,
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
      status: 'applied',
    });
  }
}

export function toBgpPeerDto(peer: InterconnectBgpPeerEntity): InterconnectBgpPeerDto {
  return {
    id: peer.id,
    memberId: peer.memberId,
    peerAddress: peer.peerAddress,
    peerAsn: peer.peerAsn,
    passwordSet: peer.passwordSet,
    bfd: peer.bfd,
    description: peer.description,
  };
}

/** Fields whose change rebuilds a link on the hosts (new pre-shared key generation). */
function linkRebuildKey(link: InterconnectLinkEntity): string {
  return JSON.stringify([link.transport, link.underlay, link.endpointA, link.endpointB]);
}

function requireUser(options: InterconnectAccessOptions): string {
  if (!options.userId) throw new BadRequestException('User not authenticated');

  return options.userId;
}

function limitReached(message: string): ConflictException {
  return new ConflictException({ message, code: INTERCONNECT_LIMIT_REACHED_CODE });
}

function unwrap<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) throw new BadRequestException(result.error);

  return result.value;
}

/** Link view of a customer looking at a network (administrators get every field). */
function linkView(
  networkId: string,
  members: readonly InterconnectMemberEntity[],
  peerings: readonly InterconnectPeeringEntity[],
  options: InterconnectAccessOptions,
): InterconnectLinkView | undefined {
  if (options.asAdmin) return undefined;

  const writers = new Map(peerings.map((peering) => [peering.id, peering.networkAId]));

  return {
    localMemberIds: new Set(members.map((member) => member.id)),
    networkIdOf: () => networkId,
    peeringWriterNetworkId: (peeringId) => writers.get(peeringId) ?? null,
  };
}
