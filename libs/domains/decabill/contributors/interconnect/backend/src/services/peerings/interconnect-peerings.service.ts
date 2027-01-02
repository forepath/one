import { randomBytes } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  INTERCONNECT_ADDRESS_CONFLICT_CODE,
  INTERCONNECT_LIMIT_REACHED_CODE,
  INTERCONNECT_PEERING_DISABLED_CODE,
  INTERCONNECT_PEERING_INVALID_CODE,
} from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type {
  InterconnectPeeringAcceptDto,
  InterconnectPeeringCreateDto,
  InterconnectPeeringDto,
  InterconnectPeeringInvitationDto,
} from '../../dto/interconnect-peerings.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { toPeeringDto } from '../../utils/interconnect-dto.utils';
import { assertNoCrossOverlap, hashPeeringToken } from '../../utils/interconnect-peerings.utils';
import { cidrsOverlap } from '../../utils/validation/interconnect-cidr.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectEventsService } from '../interconnect-events.service';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectPeeringPrefixesService } from './interconnect-peering-prefixes.service';

/**
 * Cross-customer peering (within one tenant): side A creates an expiring single-use invitation (token shown once),
 * side B accepts it with its network and gateway; each side lists the prefixes the other side may reach; a WireGuard
 * link connects the two gateways. Either side can revoke. Each side sees only the other network's name and prefixes.
 */
@Injectable()
export class InterconnectPeeringsService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly queue: InterconnectQueueService,
    private readonly events: InterconnectEventsService,
    private readonly audit: InterconnectAuditService,
    private readonly peeringPrefixes: InterconnectPeeringPrefixesService,
  ) {}

  async listPeerings(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectPeeringDto[]> {
    const network = await this.access.network(networkId, options);
    const peerings = await this.peeringsRepository.listByNetworkId(network.id);
    const otherIds = peerings
      .map((peering) => (peering.networkAId === network.id ? peering.networkBId : peering.networkAId))
      .filter((id): id is string => !!id);
    const others = new Map((await this.networksRepository.listByIds(otherIds)).map((entry) => [entry.id, entry]));

    return peerings.map((peering) => toPeeringDto(peering, network.id, others));
  }

  async createInvitation(
    networkId: string,
    dto: InterconnectPeeringCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectPeeringInvitationDto> {
    this.assertEnabled();

    const network = await this.access.writableNetwork(networkId, options);
    const gateway = await this.getGateway(network.id, dto.gatewayMemberId);

    await this.access.assertMemberHostWritable(gateway, options);
    await this.assertPeeringCapacity(network.id);

    const prefixes = await this.peeringPrefixes.normalizePrefixes(network, dto.prefixes);
    const token = randomBytes(32).toString('base64url');
    const peering = await this.peeringsRepository.save(
      this.peeringsRepository.build({
        networkAId: network.id,
        gatewayAMemberId: gateway.id,
        tokenHash: hashPeeringToken(token),
        expiresAt: new Date(Date.now() + INTERCONNECT_SETTINGS.values.peeringInvitationTtlHours * 3_600_000),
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
    const invalid = (): BadRequestException =>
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

    const gatewayB = await this.getGateway(networkB.id, dto.gatewayMemberId);

    await this.access.assertMemberHostWritable(gatewayB, options);
    await this.assertPeeringCapacity(networkB.id);

    const prefixesB = await this.peeringPrefixes.normalizePrefixes(networkB, dto.prefixes);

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
    this.queue.trigger([gatewayA.itemId, gatewayB.itemId].filter((id): id is string => !!id));

    for (const [own, peer] of [
      [networkA, networkB],
      [networkB, networkA],
    ] as const) {
      this.events.peeringAccepted(
        own.userId,
        { peeringId: peering.id, networkId: own.id, peerNetworkId: peer.id },
        { networkName: own.name, peerNetworkName: peer.name },
      );
    }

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

  private assertEnabled(): void {
    if (!INTERCONNECT_SETTINGS.values.peeringEnabled) {
      throw new ConflictException({ message: 'Peering is not available', code: INTERCONNECT_PEERING_DISABLED_CODE });
    }
  }

  private async assertPeeringCapacity(networkId: string): Promise<void> {
    const max = INTERCONNECT_SETTINGS.values.maxPeeringsPerNetwork;

    if ((await this.peeringsRepository.countOpenByNetworkId(networkId)) >= max) {
      throw new ConflictException({
        message: `At most ${max} peerings per network`,
        code: INTERCONNECT_LIMIT_REACHED_CODE,
      });
    }
  }

  private async getGateway(networkId: string, memberId: string): Promise<InterconnectMemberEntity> {
    const member = await this.membersRepository.findByIdAndNetworkId(memberId, networkId);

    if (!member) throw new NotFoundException('Member not found');

    if (member.kind !== 'server' || member.role !== 'gateway') {
      throw new BadRequestException('Peerings connect gateway servers');
    }

    return member;
  }
}
