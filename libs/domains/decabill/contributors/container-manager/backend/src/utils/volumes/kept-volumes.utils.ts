import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { StackVolume } from '../../types/swarm-volumes.types';

type KeptRow = Pick<
  ContainerSwarmVolumeEntity,
  | 'stackName'
  | 'key'
  | 'kind'
  | 'fromImage'
  | 'perServer'
  | 'placedAt'
  | 'decision'
  | 'users'
  | 'state'
  | 'reason'
  | 'candidates'
>;

/**
 * Whether data belongs to a volume, or may. No state and no open decision ever ends that: what is being moved, copied
 * or repaired is still the data of the customer. Only a volume that never had a folder and for which nothing was found
 * has none.
 */
export function mayHaveData({
  kind,
  placedAt,
  decision,
  state,
  reason,
  candidates,
}: Pick<KeptRow, 'kind' | 'placedAt' | 'decision' | 'state' | 'reason' | 'candidates'>): boolean {
  return (
    !!placedAt ||
    decision?.action === 'take_over' ||
    // The path of the customer was chosen where data is.
    (decision?.action === 'start_empty' && (kind === 'bind' || kind === 'device')) ||
    // Found, but not taken over yet, or on a server that could not be searched. Kept volumes are asked about themselves.
    candidates.some(({ source }) => !source.startsWith('volume:')) ||
    (state === 'question' && reason === 'server_unchecked') ||
    reason === 'searching'
  );
}

/** Whether a new volume can go on with kept data; otherwise the customer only learns about it. */
export function canContinue(row: KeptRow, stack: string, volume: Pick<StackVolume, 'kind' | 'perServer'>): boolean {
  return (
    !!row.placedAt &&
    !row.decision &&
    row.kind === 'volume' &&
    volume.kind === 'volume' &&
    row.perServer === volume.perServer &&
    row.users.every((user) => user.stack === stack)
  );
}

/**
 * Volumes with data that a new volume may be the new name of: the stack no longer uses them (`used`: those it does),
 * or nobody does and they are of the same stack, of the same name, or at the same path of an image. Before the volume
 * is created, the customer is asked, also about data it cannot go on with (see {@link canContinue}).
 */
export function keptVolumes<T extends KeptRow>(
  rows: readonly T[],
  used: ReadonlySet<T>,
  stack: string,
  volume: Pick<StackVolume, 'stackName' | 'key' | 'fromImage'>,
): T[] {
  const path = ({ key }: { key: string }): string => key.slice(key.indexOf(':'));

  return rows.filter(
    (row) =>
      !used.has(row) &&
      mayHaveData(row) &&
      (row.users.length > 0
        ? row.users.some((user) => user.stack === stack)
        : row.key === volume.key ||
          row.stackName === volume.stackName ||
          (row.fromImage && volume.fromImage && path(row) === path(volume))),
  );
}
