import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { JoinCandidate, SwarmServer } from '../../types/swarms.types';

export function stackOwnerOf({
  ownerModule,
  ownerRef,
}: ContainerSwarmStackEntity): { module: string; ref: string } | null {
  return ownerModule && ownerRef ? { module: ownerModule, ref: ownerRef } : null;
}

export function noticeTargetOf(node: Pick<ContainerSwarmNodeEntity, 'subscriptionId' | 'itemId'>): {
  subscriptionId: string;
  itemId: string;
} {
  return { subscriptionId: node.subscriptionId, itemId: node.itemId };
}

export function serverNameOf(server: SwarmServer | null): string {
  return server?.item.hostname?.trim() || server?.name || 'server';
}

export function lastLineOf(result: { stdout?: string }): string {
  return (result.stdout ?? '').trim().split('\n').pop()?.trim() ?? '';
}

/** Docker's explanation, shortened. */
export function dockerReasonOf(result: { stderr?: string }, max = 300): string | null {
  const text = (result.stderr ?? '')
    .split('\n')
    .map((line) => line.replace(/^Error response from daemon:\s*/i, '').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/SWMTKN-[A-Za-z0-9-]+/g, 'token')
    .replace(/\/tmp\/tmp\.[A-Za-z0-9]+/g, 'compose.yaml');

  return text ? text.slice(-max) : null;
}

export function without(candidates: readonly JoinCandidate[], reachable: readonly JoinCandidate[]): JoinCandidate[] {
  return candidates.filter((candidate) => !reachable.includes(candidate));
}
