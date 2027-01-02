import { type SwarmOptions } from '../types/container-swarms.types';
import { type SwarmServerOption } from '../types/container-swarms.types';
import { type SwarmNodeAssignment } from '../types/container-swarms.types';

/** Servers that can become part of a swarm in the given network. */
export function eligibleServers(options: SwarmOptions | null, networkId: string): SwarmServerOption[] {
  return (options?.servers ?? []).filter(
    (server) => server.swarmId === null && (options?.canAddMembers || server.networkIds.includes(networkId)),
  );
}

export function toAssignments(
  options: SwarmOptions | null,
  selected: readonly string[],
  managers: readonly string[],
): SwarmNodeAssignment[] {
  return (options?.servers ?? [])
    .filter(({ itemId }) => selected.includes(itemId))
    .map(({ subscriptionId, itemId }) => ({
      subscriptionId,
      itemId,
      role: managers.includes(itemId) ? 'manager' : 'worker',
    }));
}
