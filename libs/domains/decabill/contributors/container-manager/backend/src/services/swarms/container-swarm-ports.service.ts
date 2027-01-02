import type { InterconnectMemberInfo, InterconnectNetworkUse } from '@decabill/interconnect-api';
import { Injectable } from '@nestjs/common';

import { SWARM_PORTS } from '../../constants/container-swarm.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';

import { ContainerSwarmNetworksService } from './container-swarm-networks.service';

/** Opens the ports of a swarm between its servers in their private network. */
@Injectable()
export class ContainerSwarmPortsService {
  constructor(private readonly networks: ContainerSwarmNetworksService) {}

  async membersOf(swarm: ContainerSwarmEntity): Promise<Map<string, InterconnectMemberInfo>> {
    return new Map((await this.networks.listMembers([swarm.networkId])).map((member) => [member.itemId, member]));
  }

  use(swarm: ContainerSwarmEntity): Omit<InterconnectNetworkUse, 'module' | 'memberIds'> {
    return {
      networkId: swarm.networkId,
      ref: swarm.id,
      label: `Swarm ${swarm.name}`,
      ports: SWARM_PORTS.map((port) => ({ ...port })),
    };
  }

  /** Opens the swarm ports between the members (taken over by the servers in the background). */
  async openPorts(
    swarm: ContainerSwarmEntity,
    entries: ReadonlyArray<{ member: InterconnectMemberInfo }>,
  ): Promise<void> {
    await this.networks.saveUse({
      ...this.use(swarm),
      memberIds: entries.map((entry) => entry.member.memberId),
    });
  }

  /** Only members that are in the swarm keep the ports (and have to stay in the network). */
  async closePorts(swarm: ContainerSwarmEntity, nodes: ContainerSwarmNodeEntity[]): Promise<void> {
    const members = await this.membersOf(swarm);

    await this.networks.saveUse({
      ...this.use(swarm),
      memberIds: nodes.flatMap((node) => {
        const memberId = node.dockerNodeId ? members.get(node.itemId)?.memberId : undefined;

        return memberId ? [memberId] : [];
      }),
    });
  }
}
