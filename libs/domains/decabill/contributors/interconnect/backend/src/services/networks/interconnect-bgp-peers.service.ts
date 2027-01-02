import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER } from '../../constants/interconnect-limits.constants';
import type {
  InterconnectBgpPeerCreateDto,
  InterconnectBgpPeerDto,
  InterconnectBgpPeerUpdateDto,
} from '../../dto/interconnect-routing.dto';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectBgpPeersRepository } from '../../repositories/interconnect-bgp-peers.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import type { InterconnectAccessOptions } from '../../types/interconnect-access.types';
import { toBgpPeerDto } from '../../utils/interconnect-dto.utils';
import { limitReached, unwrap } from '../../utils/interconnect-errors.utils';
import { validateAsn } from '../../utils/validation/interconnect-numbers.utils';
import { validateBgpPassword, validateBgpPeerAddress } from '../../utils/validation/interconnect-peers.utils';
import { validateDescription } from '../../utils/validation/interconnect-texts.utils';
import { InterconnectAccessService } from '../interconnect-access.service';
import { InterconnectAuditService } from '../interconnect-audit.service';
import { InterconnectQueueService } from '../reconcile/interconnect-queue.service';
import { InterconnectTransitSecretsService } from '../reconcile/interconnect-transit-secrets.service';

import { InterconnectHistoryService } from './interconnect-history.service';
import { InterconnectMemberRulesService } from './interconnect-member-rules.service';

/** BGP neighbors of gateways outside the network. */
@Injectable()
export class InterconnectBgpPeersService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly bgpPeersRepository: InterconnectBgpPeersRepository,
    private readonly queue: InterconnectQueueService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly audit: InterconnectAuditService,
    private readonly memberRules: InterconnectMemberRulesService,
    private readonly history: InterconnectHistoryService,
  ) {}

  async createBgpPeer(
    networkId: string,
    dto: InterconnectBgpPeerCreateDto,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectBgpPeerDto> {
    const network = await this.access.writableNetwork(networkId, options);
    const member = await this.memberRules.getMember(network.id, dto.memberId);

    await this.access.assertMemberHostWritable(member, options);

    if (member.kind !== 'server' || member.role !== 'gateway') {
      throw new BadRequestException('BGP neighbors belong to gateway servers');
    }

    if ((await this.bgpPeersRepository.countByMemberId(member.id)) >= MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER) {
      throw limitReached(`At most ${MAX_INTERCONNECT_BGP_PEERS_PER_MEMBER} BGP neighbors per gateway`);
    }

    const address = unwrap(validateBgpPeerAddress(dto.peerAddress)).address;
    const password = unwrap(validateBgpPassword(dto.password));
    const peers = await this.bgpPeersRepository.listByNetworkId(network.id);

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
    await this.history.record(network, options, 'bgp_peer.create', { bgpPeerId: peer.id, peerAddress: address });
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

    const member = await this.memberRules.getMember(network.id, peer.memberId);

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

    await this.history.record(network, options, 'bgp_peer.delete', { bgpPeerId: peer.id });
    await this.audit.record(network.userId, options, {
      resourceType: 'bgp_peer',
      action: 'delete',
      resourceId: peer.id,
      networkId: network.id,
    });
  }

  private triggerMember(member: InterconnectMemberEntity): void {
    if (member.itemId) this.queue.trigger([member.itemId]);
  }
}
