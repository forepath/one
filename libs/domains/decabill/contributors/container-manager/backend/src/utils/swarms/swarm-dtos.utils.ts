import type { SwarmNodeDto } from '../../dto/container-swarm.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { SwarmServer } from '../../types/swarms.types';

export function toNodeDto(node: ContainerSwarmNodeEntity, server: SwarmServer | undefined): SwarmNodeDto {
  return {
    id: node.id,
    subscriptionId: node.subscriptionId,
    itemId: node.itemId,
    subscriptionNumber: server?.subscription.number ?? null,
    name: server?.name ?? null,
    hostname: server?.item.hostname?.trim() || null,
    role: node.role,
    actualRole: node.actualRole,
    availability: node.availability,
    state: node.state,
    reason: node.reason,
    error: node.error,
    leader: node.leader,
    taskCount: node.taskCount,
    address: node.address,
    endsAt: server?.endsAt?.toISOString() ?? null,
    joinedAt: node.joinedAt?.toISOString() ?? null,
  };
}
