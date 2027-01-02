import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  INTERCONNECT_ENDPOINT_INVALID_CODE,
  INTERCONNECT_ENDPOINT_UNREACHABLE_CODE,
  INTERCONNECT_PEERING_LINK_READ_ONLY_CODE,
} from '../../constants/interconnect-codes.constants';
import type {
  InterconnectLinkEndpointCandidatesDto,
  InterconnectLinkUpdateDto,
} from '../../dto/interconnect-links.dto';
import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import type { UnderlayEndpointInfo } from '../../types/interconnect-topology.types';
import { chooseUnderlay, underlayEndpointCandidates } from '../../utils/interconnect-underlay.utils';
import { InterconnectAccessService } from '../interconnect-access.service';

import { InterconnectUnderlayService } from './interconnect-underlay.service';

/** The two ends of a link, who may change them, and the addresses that they can be pinned to. */
@Injectable()
export class InterconnectLinkEndpointsService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly underlay: InterconnectUnderlayService,
  ) {}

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
    const link = await this.getLink(network.id, linkId);
    const [a, b] = await this.getLinkMembers(link.memberAId, link.memberBId);
    const visible = [a, b].filter(
      (member) => member.kind === 'server' && this.ownsLinkEnd(network, link, member, options),
    );
    const endpoints = await this.underlay.endpointInfos(visible);
    const list = (
      member: InterconnectMemberEntity,
    ): {
      address: string;
      family: 'ipv4' | 'ipv6';
      kind: 'public' | 'private';
      interface: string | null;
      cidr: string | null;
    }[] => {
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

  /**
   * Peering links are managed by the inviting side (network A, where the link belongs) and administrators: the
   * accepting side cannot rebuild it, rotate its key or turn the pre-shared key off.
   */
  assertLinkWritable(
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
  applyEndpointPins(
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

  async getLink(networkId: string, linkId: string): Promise<InterconnectLinkEntity> {
    const link = await this.linksRepository.findById(linkId);

    if (!link) throw new NotFoundException('Link not found');

    if (link.networkId !== networkId) {
      // Peering links belong to network A; network B reaches them through its gateway.
      const members = await this.membersRepository.listByIds([link.memberAId, link.memberBId]);

      if (!members.some((member) => member.networkId === networkId)) throw new NotFoundException('Link not found');
    }

    return link;
  }

  async getLinkMembers(aId: string, bId: string): Promise<[InterconnectMemberEntity, InterconnectMemberEntity]> {
    const members = await this.membersRepository.listByIds([aId, bId]);
    const a = members.find((member) => member.id === aId);
    const b = members.find((member) => member.id === bId);

    if (!a || !b) throw new NotFoundException('Link not found');

    return [a, b];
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
}
