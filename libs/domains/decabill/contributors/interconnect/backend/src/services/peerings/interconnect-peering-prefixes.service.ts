import { isValidationError } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import type { InterconnectPeeringDto, InterconnectPeeringUpdateDto } from '../../dto/interconnect-peerings.dto';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import type { InterconnectPeeringEntity } from '../../entities/interconnect-peering.entity';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../../repositories/interconnect-subnets.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { toPeeringDto } from '../../utils/interconnect-dto.utils';
import { assertNoCrossOverlap, noProposal } from '../../utils/interconnect-peerings.utils';
import { cidrContains } from '../../utils/validation/interconnect-cidr.utils';
import { normalizePeeringPrefixes } from '../../utils/validation/interconnect-prefixes.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';

import { InterconnectPeeringLookupService } from './interconnect-peering-lookup.service';

/** Which addresses each side of a peering shares. An extension needs the consent of the other side. */
@Injectable()
export class InterconnectPeeringPrefixesService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly queue: InterconnectQueueService,
    private readonly audit: InterconnectAuditService,
    private readonly peeringLookup: InterconnectPeeringLookupService,
  ) {}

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
    const peering = await this.peeringLookup.getOpenPeering(network.id, peeringId);
    const sideA = peering.networkAId === network.id;
    const prefixes = await this.normalizePrefixes(network, dto.prefixes);
    const other = await this.peeringLookup.findOtherNetwork(peering, network.id);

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
    const peering = await this.peeringLookup.getOpenPeering(network.id, peeringId);
    const sideA = peering.networkAId === network.id;
    const proposal = sideA ? peering.pendingPrefixesB : peering.pendingPrefixesA;
    const other = await this.peeringLookup.findOtherNetwork(peering, network.id);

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
    const peering = await this.peeringLookup.getOpenPeering(network.id, peeringId);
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

    const other = await this.peeringLookup.findOtherNetwork(peering, network.id);

    return toPeeringDto(peering, network.id, new Map(other ? [[other.id, other]] : []));
  }

  /** Prefixes of the side's overlay and announced subnets only, in private address space. */
  async normalizePrefixes(network: InterconnectNetworkEntity, raw: unknown): Promise<string[]> {
    const subnets = await this.subnetsRepository.listByNetworkId(network.id);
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

  private async triggerGateways(peering: InterconnectPeeringEntity): Promise<void> {
    this.queue.trigger(await this.peeringLookup.listGatewayItemIds(peering));
  }
}
