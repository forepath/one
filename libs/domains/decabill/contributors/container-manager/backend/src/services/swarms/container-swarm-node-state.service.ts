import { Injectable } from '@nestjs/common';

import { SWARM_NOTICE_NODE, type SwarmNodeReason } from '../../constants/container-swarm.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import type { JoinCandidate, Manager } from '../../types/swarms.types';
import { noticeTargetOf, serverNameOf } from '../../utils/swarms/swarm-nodes.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';

/** State of the servers of a swarm, and the notices about it. */
@Injectable()
export class ContainerSwarmNodeStateService {
  constructor(
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly events: ContainerSwarmEventsService,
  ) {}

  /** Saves a change of a node when it is one; the entity follows. */
  async change(
    node: ContainerSwarmNodeEntity,
    patch: Parameters<ContainerSwarmNodesRepository['patch']>[1],
  ): Promise<void> {
    const differs = Object.entries(patch).some(
      ([key, value]) => (node as never as Record<string, unknown>)[key] !== value,
    );

    if (!differs) return;

    await this.nodes.patch(node.id, patch);

    if (node.state === 'leaving' && patch.state) return;

    Object.assign(node, patch);
  }

  notifyNode(swarm: ContainerSwarmEntity, node: ContainerSwarmNodeEntity, name: string): void {
    this.events.notify(
      noticeTargetOf(node),
      SWARM_NOTICE_NODE,
      'warning',
      { swarmId: swarm.id, swarm: swarm.name, node: name, reason: node.reason ?? 'node_down' },
      {
        en: `The server ${name} has a problem in the swarm ${swarm.name}.`,
        de: `Der Server ${name} hat ein Problem im Swarm ${swarm.name}.`,
      },
    );
  }

  resolveFor(nodes: ContainerSwarmNodeEntity[], ...codes: string[]): void {
    for (const node of nodes) {
      for (const code of codes) this.events.resolve(noticeTargetOf(node), code);
    }
  }

  async failNode(
    swarm: ContainerSwarmEntity,
    entry: Manager,
    reason: SwarmNodeReason,
    error: string | null,
    before = entry.node.reason,
  ): Promise<void> {
    await this.change(entry.node, { state: 'failed', reason, error });

    // Tried again with every job: said once.
    if (before === reason) return;

    await this.events.happened(swarm, 'node.failed', { node: serverNameOf(entry.server), reason }, error ?? reason);
    this.notifyNode(swarm, entry.node, serverNameOf(entry.server));
  }

  async markJoined(candidate: JoinCandidate, dockerNodeId: string): Promise<void> {
    await this.change(candidate.node, {
      state: 'ready',
      reason: null,
      error: null,
      dockerNodeId,
      address: candidate.member.address,
      actualRole: candidate.node.role,
      joinedAt: new Date(),
    });
    this.events.resolve(noticeTargetOf(candidate.node), SWARM_NOTICE_NODE);
  }
}
