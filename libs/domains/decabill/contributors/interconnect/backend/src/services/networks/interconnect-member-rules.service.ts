import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE,
  INTERCONNECT_POOL_EXHAUSTED_CODE,
} from '../../constants/interconnect-codes.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import { allocateMemberAddress } from '../../utils/interconnect-allocation.utils';
import { limitReached } from '../../utils/interconnect-errors.utils';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';

/** What has to be true for the members of a network, whichever way they join. */
@Injectable()
export class InterconnectMemberRulesService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly topology: InterconnectTopologyService,
  ) {}

  allocateAddress(network: InterconnectNetworkEntity, members: readonly InterconnectMemberEntity[]): string {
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
  assertTopology(members: readonly InterconnectMemberEntity[]): void {
    const max = INTERCONNECT_SETTINGS.values.maxLinksPerMember;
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
  async assertSingleDynamicNetwork(itemId: string, networkId: string): Promise<void> {
    const memberships = (await this.membersRepository.listByItemId(itemId)).filter(
      (member) => member.networkId !== networkId,
    );

    if (memberships.length === 0) return;

    const networks = await this.networksRepository.listByIds(memberships.map((member) => member.networkId));

    if (networks.some((network) => network.mode === 'dynamic')) {
      throw new ConflictException({
        message: 'A server can be in only one network with dynamic routing',
        code: INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE,
      });
    }
  }

  async getMember(networkId: string, memberId: string): Promise<InterconnectMemberEntity> {
    const member = await this.membersRepository.findByIdAndNetworkId(memberId, networkId);

    if (!member) throw new NotFoundException('Member not found');

    return member;
  }
}
