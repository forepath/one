import { BadRequestException, Injectable } from '@nestjs/common';

import type {
  InterconnectLinkDto,
  InterconnectLinkUpdateDto,
  InterconnectPskRotateDto,
} from '../../dto/interconnect-links.dto';
import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectPeeringsRepository } from '../../repositories/interconnect-peerings.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { linkView, toLinkDto } from '../../utils/interconnect-dto.utils';
import { unwrap } from '../../utils/interconnect-errors.utils';
import { linkRebuildKey, nextPskGeneration, rotatePskOnRebuild } from '../../utils/interconnect-link-parameters.utils';
import { chooseUnderlay } from '../../utils/interconnect-underlay.utils';
import { validateWireguardKey } from '../../utils/validation/interconnect-peers.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectHistoryService } from '../networks/interconnect-history.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';
import { InterconnectTransitSecretsService } from '../reconcile/interconnect-transit-secrets.service';

import { InterconnectLinkEndpointsService } from './interconnect-link-endpoints.service';
import { InterconnectTopologyService } from './interconnect-topology.service';
import { InterconnectUnderlayService } from './interconnect-underlay.service';

/** Links between members: transport, underlay, pinned endpoints and pre-shared keys. */
@Injectable()
export class InterconnectLinksService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly topology: InterconnectTopologyService,
    private readonly underlay: InterconnectUnderlayService,
    private readonly queue: InterconnectQueueService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly audit: InterconnectAuditService,
    private readonly linkEndpoints: InterconnectLinkEndpointsService,
    private readonly history: InterconnectHistoryService,
  ) {}

  async listLinks(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectLinkDto[]> {
    const network = await this.access.network(networkId, options);
    const [links, members, peerings] = await Promise.all([
      this.listNetworkLinks(network.id),
      this.membersRepository.listByNetworkId(network.id),
      this.peeringsRepository.listByNetworkId(network.id),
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
    const link = await this.linkEndpoints.getLink(network.id, linkId);

    this.linkEndpoints.assertLinkWritable(network, link, options);

    const [a, b] = await this.linkEndpoints.getLinkMembers(link.memberAId, link.memberBId);

    await this.access.assertMemberHostWritable(a, options);
    await this.access.assertMemberHostWritable(b, options);

    const rebuildBefore = linkRebuildKey(link);
    const pskBefore = link.pskGeneration;
    const pinsChanged = dto.endpointA !== undefined || dto.endpointB !== undefined;
    const pins = {
      a: dto.endpointA !== undefined ? dto.endpointA || null : (link.endpointPinA ?? null),
      b: dto.endpointB !== undefined ? dto.endpointB || null : (link.endpointPinB ?? null),
    };
    const endpoints = pinsChanged || dto.underlay === 'private' ? await this.underlay.endpointInfos([a, b]) : null;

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
      this.linkEndpoints.applyEndpointPins(network, link, [a, b], endpoints, dto, pins, options);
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
    this.queue.trigger([a.itemId, b.itemId].filter((id): id is string => !!id));
    await this.history.record(network, options, 'link.update', {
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

    return await this.toDto(network, (await this.linksRepository.findById(link.id)) ?? link, options);
  }

  /** New pre-shared key for both ends (transit only). External ends need the key from the browser. */
  async rotatePsk(
    networkId: string,
    linkId: string,
    dto: InterconnectPskRotateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const link = await this.linkEndpoints.getLink(network.id, linkId);

    this.linkEndpoints.assertLinkWritable(network, link, options);

    const [a, b] = await this.linkEndpoints.getLinkMembers(link.memberAId, link.memberBId);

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

    this.queue.trigger([a.itemId, b.itemId].filter((id): id is string => !!id));
    await this.history.record(network, options, 'link.psk_rotate', {
      linkId: link.id,
      generation: link.pskGeneration,
    });
    await this.audit.record(network.userId, options, {
      resourceType: 'link',
      action: 'rotate_psk',
      resourceId: link.id,
      networkId: network.id,
    });

    return await this.toDto(network, link, options);
  }

  /** Mesh links of the network plus peering links ending in its gateways. */
  async listNetworkLinks(networkId: string): Promise<InterconnectLinkEntity[]> {
    const members = await this.membersRepository.listByNetworkId(networkId);
    const [own, touching] = await Promise.all([
      this.linksRepository.listByNetworkId(networkId),
      this.linksRepository.listByMemberIds(members.map((member) => member.id)),
    ]);

    return [...new Map([...own, ...touching].map((link) => [link.id, link])).values()];
  }

  private async toDto(
    network: InterconnectNetworkEntity,
    link: InterconnectLinkEntity,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectLinkDto> {
    if (!link.peeringId || options.asAdmin) return toLinkDto(link);

    const [members, peerings] = await Promise.all([
      this.membersRepository.listByNetworkId(network.id),
      this.peeringsRepository.listByNetworkId(network.id),
    ]);

    return toLinkDto(link, linkView(network.id, members, peerings, options));
  }
}
