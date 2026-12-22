import { createHash, randomBytes } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import {
  INTERCONNECT_ADDRESS_CONFLICT_CODE,
  INTERCONNECT_LIMIT_REACHED_CODE,
  INTERCONNECT_PEERING_DISABLED_CODE,
  INTERCONNECT_PEERING_INVALID_CODE,
  INTERCONNECT_PEERING_NO_PROPOSAL_CODE,
} from '../constants/interconnect.constants';
import {
  interconnectMaxPeeringsPerNetwork,
  interconnectPeeringEnabled,
  interconnectPeeringInvitationTtlMs,
} from '../constants/interconnect.settings';
import type {
  InterconnectPeeringAcceptDto,
  InterconnectPeeringCreateDto,
  InterconnectPeeringDto,
  InterconnectPeeringInvitationDto,
  InterconnectPeeringUpdateDto,
} from '../dto/interconnect.dto';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { InterconnectPeeringEntity } from '../entities/interconnect-peering.entity';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import {
  cidrContains,
  cidrsOverlap,
  isValidationError,
  normalizePeeringPrefixes,
} from '../utils/interconnect-validation.utils';

import { InterconnectAccessService, type InterconnectAccessOptions } from './interconnect-access.service';
import { InterconnectAuditService } from './interconnect-audit.service';
import { InterconnectEventsService } from './interconnect-events.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';
import { InterconnectTopologyService } from './interconnect-topology.service';

/** SHA-256 (hex) of an invitation token: only the hash is stored. */
export function hashPeeringToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Cross-customer peering (within one tenant): side A creates an expiring single-use invitation (token shown once),
 * side B accepts it with its network and gateway; each side lists the prefixes the other side may reach; a WireGuard
 * link connects the two gateways. Either side can revoke. Each side sees only the other network's name and prefixes.
 */
@Injectable()
export class InterconnectPeeringsService {
  private readonly logger = new Logger(InterconnectPeeringsService.name);

  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly reconciler: InterconnectReconcilerService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    @Optional() private readonly emailPublisher?: BillingEmailPublisher,
  ) {}

  async listPeerings(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectPeeringDto[]> {
    const network = await this.access.network(networkId, options);
    const peerings = await this.peeringsRepository.findByNetworkId(network.id);
    const otherIds = peerings
      .map((peering) => (peering.networkAId === network.id ? peering.networkBId : peering.networkAId))
      .filter((id): id is string => !!id);
    const others = new Map((await this.networksRepository.findByIds(otherIds)).map((entry) => [entry.id, entry]));

    return peerings.map((peering) => toPeeringDto(peering, network.id, others));
  }

  async createInvitation(
    networkId: string,
    dto: InterconnectPeeringCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPeeringInvitationDto> {
    this.assertEnabled();

    const network = await this.access.writableNetwork(networkId, options);
    const gateway = await this.requireGateway(network.id, dto.gatewayMemberId);

    await this.access.assertMemberHostWritable(gateway, options);
    await this.assertPeeringCapacity(network.id);

    const prefixes = await this.normalizePrefixes(network, dto.prefixes);
    const token = randomBytes(32).toString('base64url');
    const peering = await this.peeringsRepository.save(
      this.peeringsRepository.build({
        networkAId: network.id,
        gatewayAMemberId: gateway.id,
        tokenHash: hashPeeringToken(token),
        expiresAt: new Date(Date.now() + interconnectPeeringInvitationTtlMs()),
        prefixesA: prefixes,
        createdByUserId: options.actorUserId ?? options.userId ?? network.userId,
      }),
    );

    this.events.peeringRequested(network.userId, { peeringId: peering.id, networkId: network.id });
    await this.audit.record(network.userId, options, {
      resourceType: 'peering',
      action: 'create',
      resourceId: peering.id,
      networkId: network.id,
      context: { prefixes },
    });

    return { ...toPeeringDto(peering, network.id, new Map()), token };
  }

  /** Accepts an invitation (single use: concurrent accepts race on the database, one wins). */
  async accept(dto: InterconnectPeeringAcceptDto, options: InterconnectAccessOptions): Promise<InterconnectPeeringDto> {
    this.assertEnabled();

    const networkB = await this.access.writableNetwork(dto.networkId, options);
    const invalid = () =>
      new BadRequestException({
        message: 'The invitation is invalid, used or expired',
        code: INTERCONNECT_PEERING_INVALID_CODE,
      });
    const peering = await this.peeringsRepository.findPendingByTokenHash(hashPeeringToken(dto.token));

    if (!peering) throw invalid();

    if (!peering.expiresAt || peering.expiresAt.getTime() <= Date.now()) {
      await this.peeringsRepository.transitionStatus(peering.id, ['pending'], 'expired');

      throw invalid();
    }

    if (peering.networkAId === networkB.id) throw new BadRequestException('A network cannot peer with itself');

    const networkA = await this.networksRepository.findById(peering.networkAId);
    const gatewayA = peering.gatewayAMemberId ? await this.membersRepository.findById(peering.gatewayAMemberId) : null;

    if (!networkA || !gatewayA) throw invalid();

    if (
      cidrsOverlap(networkA.ipv4Cidr, networkB.ipv4Cidr) ||
      (networkA.ipv6Cidr && networkB.ipv6Cidr && cidrsOverlap(networkA.ipv6Cidr, networkB.ipv6Cidr))
    ) {
      throw new ConflictException({ message: 'The two networks overlap', code: INTERCONNECT_ADDRESS_CONFLICT_CODE });
    }

    const gatewayB = await this.requireGateway(networkB.id, dto.gatewayMemberId);

    await this.access.assertMemberHostWritable(gatewayB, options);
    await this.assertPeeringCapacity(networkB.id);

    const prefixesB = await this.normalizePrefixes(networkB, dto.prefixes);

    assertNoCrossOverlap(prefixesB, peering.prefixesA, networkA);
    assertNoCrossOverlap(peering.prefixesA, prefixesB, networkB);

    const accepted = await this.peeringsRepository.accept(peering.id, {
      networkBId: networkB.id,
      gatewayBMemberId: gatewayB.id,
      prefixesB,
      acceptedByUserId: options.actorUserId ?? options.userId ?? networkB.userId,
    });

    if (!accepted) throw invalid();

    const link = await this.topology.createPeeringLink(networkA, peering.id, gatewayA, gatewayB);

    await this.peeringsRepository.setLinkId(peering.id, link.id);
    this.reconciler.trigger([gatewayA.itemId, gatewayB.itemId].filter((id): id is string => !!id));

    for (const [owner, networkId] of [
      [networkA.userId, networkA.id],
      [networkB.userId, networkB.id],
    ] as const) {
      this.events.peeringAccepted(owner, {
        peeringId: peering.id,
        networkId,
        peerNetworkId: networkId === networkA.id ? networkB.id : networkA.id,
      });
    }

    this.sendEmail('interconnect_peering.accepted', networkA, networkB);
    this.sendEmail('interconnect_peering.accepted', networkB, networkA);

    await this.audit.record(networkB.userId, options, {
      resourceType: 'peering',
      action: 'accept',
      resourceId: peering.id,
      networkId: networkB.id,
      context: { prefixes: prefixesB },
    });

    const updated = await this.peeringsRepository.findById(peering.id);

    return toPeeringDto(updated ?? peering, networkB.id, new Map([[networkA.id, networkA]]));
  }

  /**
   * Changes the prefixes this side shares. Before acceptance (and for reductions: every new prefix inside a current
   * one) the change takes effect at once; an extension of an accepted peering is stored as a proposal the other side
   * confirms ({@link confirmPrefixes}) or rejects, the effective prefixes stay until then.
   */
  async updatePrefixes(
    networkId: string,
    peeringId: string,
    dto: InterconnectPeeringUpdateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPeeringDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const peering = await this.requireOpenPeering(network.id, peeringId);
    const sideA = peering.networkAId === network.id;
    const prefixes = await this.normalizePrefixes(network, dto.prefixes);
    const other = await this.otherNetwork(peering, network.id);

    if (other) {
      assertNoCrossOverlap(prefixes, sideA ? peering.prefixesB : peering.prefixesA, other);
      assertNoCrossOverlap(prefixes, (sideA ? peering.pendingPrefixesB : peering.pendingPrefixesA) ?? [], null);
    }

    const effective = sideA ? peering.prefixesA : peering.prefixesB;
    const immediate =
      peering.status === 'pending' || prefixes.every((prefix) => effective.some((own) => cidrContains(own, prefix)));
    const patch = immediate
      ? sideA
        ? { prefixesA: prefixes, pendingPrefixesA: null }
        : { prefixesB: prefixes, pendingPrefixesB: null }
      : sideA
        ? { pendingPrefixesA: prefixes }
        : { pendingPrefixesB: prefixes };

    if (!(await this.peeringsRepository.updatePrefixes(peering.id, patch))) {
      throw new ConflictException('The peering is no longer open');
    }

    Object.assign(peering, patch);

    if (immediate) await this.triggerGateways(peering);

    await this.audit.record(network.userId, options, {
      resourceType: 'peering',
      action: immediate ? 'update' : 'prefixes_proposed',
      resourceId: peering.id,
      networkId: network.id,
      context: { prefixes },
    });

    return toPeeringDto(peering, network.id, new Map(other ? [[other.id, other]] : []));
  }

  /** Confirms the other side's open prefix proposal: it becomes effective and both gateways are reconciled. */
  async confirmPrefixes(
    networkId: string,
    peeringId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPeeringDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const peering = await this.requireOpenPeering(network.id, peeringId);
    const sideA = peering.networkAId === network.id;
    const proposal = sideA ? peering.pendingPrefixesB : peering.pendingPrefixesA;
    const other = await this.otherNetwork(peering, network.id);

    if (!proposal || !other || peering.status !== 'active') throw noProposal();

    // Validated again: the proposing side may have removed subnets since.
    const prefixes = await this.normalizePrefixes(other, proposal);

    assertNoCrossOverlap(prefixes, sideA ? peering.prefixesA : peering.prefixesB, network);

    const patch = sideA
      ? { prefixesB: prefixes, pendingPrefixesB: null }
      : { prefixesA: prefixes, pendingPrefixesA: null };

    if (!(await this.peeringsRepository.updatePrefixes(peering.id, patch))) {
      throw new ConflictException('The peering is no longer open');
    }

    Object.assign(peering, patch);
    await this.triggerGateways(peering);
    await this.audit.record(network.userId, options, {
      resourceType: 'peering',
      action: 'prefixes_confirmed',
      resourceId: peering.id,
      networkId: network.id,
      context: { prefixes },
    });

    return toPeeringDto(peering, network.id, new Map([[other.id, other]]));
  }

  /** Rejects the other side's open prefix proposal (its effective prefixes stay). */
  async rejectPrefixes(
    networkId: string,
    peeringId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPeeringDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const peering = await this.requireOpenPeering(network.id, peeringId);
    const sideA = peering.networkAId === network.id;
    const proposal = sideA ? peering.pendingPrefixesB : peering.pendingPrefixesA;

    if (!proposal) throw noProposal();

    const patch = sideA ? { pendingPrefixesB: null } : { pendingPrefixesA: null };

    if (!(await this.peeringsRepository.updatePrefixes(peering.id, patch))) {
      throw new ConflictException('The peering is no longer open');
    }

    Object.assign(peering, patch);
    await this.audit.record(network.userId, options, {
      resourceType: 'peering',
      action: 'prefixes_rejected',
      resourceId: peering.id,
      networkId: network.id,
      context: { prefixes: proposal },
    });

    const other = await this.otherNetwork(peering, network.id);

    return toPeeringDto(peering, network.id, new Map(other ? [[other.id, other]] : []));
  }

  async revoke(networkId: string, peeringId: string, options: InterconnectAccessOptions): Promise<void> {
    const network = await this.access.writableNetwork(networkId, options);
    const peering = await this.requirePeering(network.id, peeringId);

    if (!(await this.peeringsRepository.transitionStatus(peering.id, ['pending', 'active'], 'revoked'))) {
      throw new ConflictException('The peering is no longer open');
    }

    const itemIds = await this.gatewayItemIds(peering);

    await this.linksRepository.deleteByPeeringId(peering.id);
    this.reconciler.trigger(itemIds);

    const otherId = peering.networkAId === network.id ? peering.networkBId : peering.networkAId;
    const other = otherId ? await this.networksRepository.findById(otherId) : null;

    for (const owner of [network, other]) {
      if (owner) this.events.peeringRevoked(owner.userId, { peeringId: peering.id, networkId: owner.id });
    }

    // The revoking side knows already; an administrator's revocation is announced to both sides.
    if (other) this.sendEmail('interconnect_peering.revoked', other, network);

    if (options.asAdmin) this.sendEmail('interconnect_peering.revoked', network, other);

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

    for (const peering of await this.peeringsRepository.findExpiredPending(now)) {
      if (await this.peeringsRepository.transitionStatus(peering.id, ['pending'], 'expired')) expired += 1;
    }

    return expired;
  }

  // ---- helpers ----

  /** Peering email to the owner of `own` (best effort: a failed email never fails the peering change). */
  private sendEmail(
    eventType: 'interconnect_peering.accepted' | 'interconnect_peering.revoked',
    own: InterconnectNetworkEntity,
    peer: InterconnectNetworkEntity | null,
  ): void {
    this.emailPublisher
      ?.publishInterconnectPeeringChanged(eventType, own.userId, {
        networkName: own.name,
        peerNetworkName: peer?.name ?? null,
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Interconnect ${eventType} email failed for network ${own.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }

  private assertEnabled(): void {
    if (!interconnectPeeringEnabled()) {
      throw new ConflictException({ message: 'Peering is not available', code: INTERCONNECT_PEERING_DISABLED_CODE });
    }
  }

  private async assertPeeringCapacity(networkId: string): Promise<void> {
    const max = interconnectMaxPeeringsPerNetwork();

    if ((await this.peeringsRepository.countOpenByNetworkId(networkId)) >= max) {
      throw new ConflictException({
        message: `At most ${max} peerings per network`,
        code: INTERCONNECT_LIMIT_REACHED_CODE,
      });
    }
  }

  private async requireGateway(networkId: string, memberId: string): Promise<InterconnectMemberEntity> {
    const member = await this.membersRepository.findByIdAndNetworkId(memberId, networkId);

    if (!member) throw new NotFoundException('Member not found');

    if (member.kind !== 'server' || member.role !== 'gateway') {
      throw new BadRequestException('Peerings connect gateway servers');
    }

    return member;
  }

  private async requireOpenPeering(networkId: string, peeringId: string): Promise<InterconnectPeeringEntity> {
    const peering = await this.requirePeering(networkId, peeringId);

    if (peering.status !== 'pending' && peering.status !== 'active') {
      throw new ConflictException('The peering is no longer open');
    }

    return peering;
  }

  private async otherNetwork(
    peering: InterconnectPeeringEntity,
    networkId: string,
  ): Promise<InterconnectNetworkEntity | null> {
    const otherId = peering.networkAId === networkId ? peering.networkBId : peering.networkAId;

    return otherId ? await this.networksRepository.findById(otherId) : null;
  }

  private async requirePeering(networkId: string, peeringId: string): Promise<InterconnectPeeringEntity> {
    const peering = await this.peeringsRepository.findByNetworkIdAndId(networkId, peeringId);

    if (!peering) throw new NotFoundException('Peering not found');

    return peering;
  }

  /** Prefixes of the side's overlay and announced subnets only, in private address space. */
  private async normalizePrefixes(network: InterconnectNetworkEntity, raw: unknown): Promise<string[]> {
    const subnets = await this.subnetsRepository.findByNetworkId(network.id);
    const result = normalizePeeringPrefixes(raw, {
      within: [
        network.ipv4Cidr,
        ...(network.ipv6Cidr ? [network.ipv6Cidr] : []),
        ...subnets.map((subnet) => subnet.cidr),
      ],
    });

    if (isValidationError(result)) throw new BadRequestException(result.error);

    return result.value;
  }

  private async gatewayItemIds(peering: InterconnectPeeringEntity): Promise<string[]> {
    const ids = [peering.gatewayAMemberId, peering.gatewayBMemberId].filter((id): id is string => !!id);

    return (await this.membersRepository.findByIds(ids))
      .map((member) => member.itemId)
      .filter((id): id is string => !!id);
  }

  private async triggerGateways(peering: InterconnectPeeringEntity): Promise<void> {
    this.reconciler.trigger(await this.gatewayItemIds(peering));
  }
}

/** The other side is reduced to its network name and the prefixes it shares. */
export function toPeeringDto(
  peering: InterconnectPeeringEntity,
  networkId: string,
  others: ReadonlyMap<string, InterconnectNetworkEntity>,
): InterconnectPeeringDto {
  const side: 'a' | 'b' = peering.networkAId === networkId ? 'a' : 'b';
  const otherId = side === 'a' ? peering.networkBId : peering.networkAId;
  const other = otherId ? others.get(otherId) : undefined;

  return {
    id: peering.id,
    status: peering.status,
    side,
    networkId,
    gatewayMemberId: side === 'a' ? peering.gatewayAMemberId : peering.gatewayBMemberId,
    prefixes: side === 'a' ? peering.prefixesA : peering.prefixesB,
    pendingPrefixes: (side === 'a' ? peering.pendingPrefixesA : peering.pendingPrefixesB) ?? null,
    remote: other
      ? {
          networkName: other.name,
          prefixes: side === 'a' ? peering.prefixesB : peering.prefixesA,
          pendingPrefixes: (side === 'a' ? peering.pendingPrefixesB : peering.pendingPrefixesA) ?? null,
        }
      : null,
    expiresAt:
      side === 'a' && peering.status === 'pending' && peering.expiresAt ? peering.expiresAt.toISOString() : null,
    linkId: peering.linkId,
    createdAt: peering.createdAt.toISOString(),
  };
}

function noProposal(): ConflictException {
  return new ConflictException({
    message: 'The other side has no open prefix proposal',
    code: INTERCONNECT_PEERING_NO_PROPOSAL_CODE,
  });
}

/** Prefixes of one side never overlap the other side's prefixes or (when given) the other network's overlay. */
function assertNoCrossOverlap(
  prefixes: readonly string[],
  otherPrefixes: readonly string[],
  otherNetwork: InterconnectNetworkEntity | null,
): void {
  const taken = [
    ...otherPrefixes,
    ...(otherNetwork ? [otherNetwork.ipv4Cidr, ...(otherNetwork.ipv6Cidr ? [otherNetwork.ipv6Cidr] : [])] : []),
  ];

  for (const prefix of prefixes) {
    const conflict = taken.find((other) => cidrsOverlap(other, prefix));

    if (conflict) {
      throw new ConflictException({
        message: `The prefix ${prefix} overlaps ${conflict} of the other network`,
        code: INTERCONNECT_ADDRESS_CONFLICT_CODE,
      });
    }
  }
}
