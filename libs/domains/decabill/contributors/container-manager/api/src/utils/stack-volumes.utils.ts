import type { SwarmStackVolume } from '../types/swarm-stacks.types';

/** Volumes that need the customer before a stack is saved. */
export function openStackVolumes(volumes: readonly SwarmStackVolume[]): SwarmStackVolume[] {
  return volumes.filter(
    ({ question, isNew, perServer, servers }) => question || (isNew && !perServer && servers.length > 0),
  );
}
