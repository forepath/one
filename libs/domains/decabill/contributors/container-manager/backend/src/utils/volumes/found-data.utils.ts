import { UNCHECKED_SOURCE } from '../../constants/swarm-volume-reasons.constants';
import type { SwarmVolumeCandidate } from '../../types/swarm-volumes.types';

/** Data that was found; the servers that could not be searched are in {@link uncheckedServers}. */
export function foundData(candidates: readonly SwarmVolumeCandidate[]): SwarmVolumeCandidate[] {
  return candidates.filter(({ source }) => source !== UNCHECKED_SOURCE);
}

export function uncheckedServers(
  candidates: readonly SwarmVolumeCandidate[],
): Array<{ itemId: string; serverName: string }> {
  return candidates
    .filter(({ source }) => source === UNCHECKED_SOURCE)
    .map(({ itemId, serverName }) => ({ itemId, serverName }));
}
