import { ConflictException, Injectable } from '@nestjs/common';

import {
  INTERCONNECT_ADDRESS_CONFLICT_CODE,
  INTERCONNECT_POOL_EXHAUSTED_CODE,
} from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type {
  InterconnectAdminNetworkListDto,
  InterconnectAdminNetworkQueryDto,
  InterconnectLimitsDto,
  InterconnectNetworkCreateDto,
  InterconnectNetworkDetailDto,
  InterconnectNetworkDto,
  InterconnectNetworkListDto,
  InterconnectNetworkUpdateDto,
} from '../../dto/interconnect-networks.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import { InterconnectUlaRepository } from '../../repositories/interconnect-ula.repository';
import type { InterconnectAccessOptions, InterconnectCustomerState } from '../../types/interconnect-access.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { allocateNetworkCidr, allocateUlaNetwork, generateUlaPrefix } from '../../utils/interconnect-allocation.utils';
import { linkView, toLinkDto, toMemberDto, toNetworkDto, toSubnetDto } from '../../utils/interconnect-dto.utils';
import { getCallerId, limitReached, unwrap } from '../../utils/interconnect-errors.utils';
import { interconnectNetworkPrefixLength } from '../../utils/interconnect-ranges.utils';
import { externalMembersWithoutTransit } from '../../utils/interconnect-topology.utils';
import { interconnectWarning } from '../../utils/interconnect-warnings.utils';
import { validateMtu } from '../../utils/validation/interconnect-numbers.utils';
import { findOverlayConflicts, validateOverlayCidr } from '../../utils/validation/interconnect-prefixes.utils';
import { validateDescription, validateNetworkName } from '../../utils/validation/interconnect-texts.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectLinksService } from '../links/interconnect-links.service';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';
import { InterconnectUnderlayService } from '../links/interconnect-underlay.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectUsesService } from './interconnect-uses.service';

/** Networks of a customer. Every change is stored first, then the servers follow in the background. */
@Injectable()
export class InterconnectNetworksService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly ulaRepository: InterconnectUlaRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly underlay: InterconnectUnderlayService,
    private readonly queue: InterconnectQueueService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    private readonly links: InterconnectLinksService,
    private readonly history: InterconnectHistoryService,
    private readonly uses: InterconnectUsesService,
  ) {}

  limits(): InterconnectLimitsDto {
    return {
      maxNetworks: INTERCONNECT_SETTINGS.values.maxNetworksPerCustomer,
      maxMembersPerNetwork: INTERCONNECT_SETTINGS.values.maxMembersPerNetwork,
      maxExternalMembersPerNetwork: INTERCONNECT_SETTINGS.values.maxExternalMembersPerNetwork,
      maxLinksPerMember: INTERCONNECT_SETTINGS.values.maxLinksPerMember,
      maxSubnetsPerMember: INTERCONNECT_SETTINGS.values.maxSubnetsPerMember,
      maxPeeringsPerNetwork: INTERCONNECT_SETTINGS.values.maxPeeringsPerNetwork,
      dynamicRoutingEnabled: INTERCONNECT_SETTINGS.values.dynamicRoutingEnabled,
      peeringEnabled: INTERCONNECT_SETTINGS.values.peeringEnabled,
    };
  }

  async listNetworks(options: InterconnectAccessOptions): Promise<InterconnectNetworkListDto> {
    const userId = getCallerId(options);
    const networks = await this.networksRepository.listByUserId(userId);
    const state = await this.access.customerState(userId, options);

    return {
      items: await this.toDtos(networks, state),
      total: networks.length,
      ...state,
      limits: this.limits(),
    };
  }

  async listAdminNetworks(query: InterconnectAdminNetworkQueryDto): Promise<InterconnectAdminNetworkListDto> {
    const page = await this.networksRepository.listPage({
      userId: query.userId,
      search: query.search,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
    });

    return { items: await this.toDtos(page.rows, { readOnly: false, serviceRequired: false }), total: page.total };
  }

  async getNetwork(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectNetworkDetailDto> {
    const network = await this.access.network(networkId, options);
    const [members, links, subnets, peerings] = await Promise.all([
      this.membersRepository.listByNetworkId(network.id),
      this.links.listNetworkLinks(network.id),
      this.subnetsRepository.listByNetworkId(network.id),
      this.peeringsRepository.listByNetworkId(network.id),
    ]);
    const state = await this.access.customerState(network.userId, options);
    const warnings: InterconnectWarning[] = [];

    if (externalMembersWithoutTransit(members)) {
      warnings.push(interconnectWarning('INTERCONNECT_EXTERNAL_WITHOUT_HUB'));
    }

    warnings.push(...(await this.underlay.stalePinWarnings(links, members)));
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
      uses: await this.uses.listUses(network.id),
      warnings,
    };
  }

  async createNetwork(
    dto: InterconnectNetworkCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectNetworkDetailDto> {
    const userId = getCallerId(options);

    await this.access.assertCanPrepare(userId, options);

    if ((await this.networksRepository.countByUserId(userId)) >= INTERCONNECT_SETTINGS.values.maxNetworksPerCustomer) {
      throw limitReached(`At most ${INTERCONNECT_SETTINGS.values.maxNetworksPerCustomer} networks are allowed`);
    }

    const name = unwrap(validateNetworkName(dto.name));

    if (await this.networksRepository.findByUserIdAndName(userId, name)) {
      throw new ConflictException('A network with this name exists already');
    }

    const description = unwrap(validateDescription(dto.description));
    const mtu = unwrap(validateMtu(dto.mtu));
    const existing = await this.networksRepository.listCidrs();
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
        INTERCONNECT_SETTINGS.values.overlayPoolV4,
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

    if (dto.ipv6 ?? INTERCONNECT_SETTINGS.values.ipv6UlaEnabled) {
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

    await this.history.record(network, options, 'network.create', { name });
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
      await this.queue.triggerNetwork(network.id);
    }

    await this.history.record(network, options, 'network.update', { changes });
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
    const members = await this.membersRepository.listByNetworkId(network.id);

    for (const member of members) await this.access.assertMemberHostWritable(member, options);

    await this.uses.assertNotInUse(network.id);

    const itemIds = await this.queue.itemIdsOfNetworks([network.id]);
    const peerings = await this.peeringsRepository.listByNetworkId(network.id);

    for (const peering of peerings) {
      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked')) {
        await this.linksRepository.deleteByPeeringId(peering.id);
      }
    }

    await this.networksRepository.deleteById(network.id);
    this.queue.trigger(itemIds);
    this.events.networkDeleted(network.userId, { networkId: network.id, name: network.name });
    await this.audit.record(network.userId, options, {
      resourceType: 'network',
      action: 'delete',
      resourceId: network.id,
      networkId: network.id,
    });
  }

  private async toDtos(
    networks: readonly InterconnectNetworkEntity[],
    state: InterconnectCustomerState,
  ): Promise<InterconnectNetworkDto[]> {
    const ids = networks.map((network) => network.id);
    const [members, links] = await Promise.all([
      this.membersRepository.listByNetworkIds(ids),
      this.linksRepository.listByNetworkIds(ids),
    ]);
    const result: InterconnectNetworkDto[] = [];

    for (const network of networks) {
      const peerings = await this.peeringsRepository.listByNetworkId(network.id);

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
}
