import { SWARM_VOLUME_NODE_LABEL_PREFIX } from '../../constants/container-swarm-volumes.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type {
  SwarmVolumeCandidate,
  SwarmVolumeCopyPatch,
  SwarmVolumeStatus,
  SwarmVolumesView,
} from '../../types/swarm-volumes.types';
import type { SwarmServer, SwarmPass } from '../../types/swarms.types';

import { serverLabel } from './volume-hosts.utils';
import { volumeNodeLabel } from './volume-names.utils';

export function candidate(
  node: ContainerSwarmNodeEntity,
  server: Parameters<typeof serverLabel>[0],
  { source, bytes }: { source: string; bytes: number },
): SwarmVolumeCandidate {
  return { itemId: node.itemId, serverName: serverLabel(server), source, bytes };
}

export function currentLabels(pass: SwarmPass): Map<string, Set<string>> {
  const facts = new Map(pass.observation.nodes.map((node) => [node.dockerNodeId, node.facts.labels]));

  return new Map(
    pass.nodes.map((node) => [
      node.itemId,
      new Set(
        Object.keys(facts.get(node.dockerNodeId ?? '') ?? {})
          .filter((label) => label.startsWith(SWARM_VOLUME_NODE_LABEL_PREFIX))
          .map((label) => label.slice(volumeNodeLabel('').length)),
      ),
    ]),
  );
}

export function copyOf(
  view: SwarmVolumesView,
  row: Pick<ContainerSwarmVolumeEntity, 'id'>,
  itemId: string,
): ContainerSwarmVolumeCopyEntity | undefined {
  return view.copies.find((copy) => copy.volumeId === row.id && copy.itemId === itemId);
}

/** Highest counter ever seen of a volume. Global services have separate data, so there only that of the server. */
export function highest(
  view: SwarmVolumesView,
  row: Pick<ContainerSwarmVolumeEntity, 'id' | 'perServer'>,
  itemId?: string,
): number {
  return Math.max(
    0,
    ...view.copies
      .filter((copy) => copy.volumeId === row.id && (!row.perServer || copy.itemId === itemId))
      .map(({ count }) => count),
  );
}

export function dateOf(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

/** Notes when a backup was restored into a directory: what the restore wrote down, or what its counter says. */
export function restoreOf(copy: ContainerSwarmVolumeCopyEntity, seen: SwarmVolumeStatus): SwarmVolumeCopyPatch {
  if (seen.restored) {
    const { at, backupAt } = seen.restored;

    // Written again only when it is another one: every new object would be a change.
    return copy.restoredAt?.getTime() === at * 1000
      ? {}
      : { restoredAt: new Date(at * 1000), backupAt: backupAt === null ? null : new Date(backupAt * 1000) };
  }

  // A restore continues the counter at its own time; starts alone never get there.
  const restored = !!copy.seenAt && seen.count > copy.count && seen.count * 1000 >= copy.seenAt.getTime();

  return restored ? { restoredAt: new Date(Math.min(seen.count * 1000, Date.now())), backupAt: null } : {};
}

export function reachable(pass: SwarmPass, view: SwarmVolumesView, itemId: string): SwarmServer | null {
  return view.status.get(itemId) instanceof Map ? (pass.servers.get(itemId) ?? null) : null;
}

/** A label that is there may stay while nothing speaks against it (the server may just not answer). */
export function mayStay(view: SwarmVolumesView, node: ContainerSwarmNodeEntity, id: string): boolean {
  const row = view.rows.find((entry) => entry.id === id);
  const state = row && copyOf(view, row, node.itemId)?.state;
  const status = view.status.get(node.itemId);
  // Docker would start the service on that other volume again and again.
  const taken = status instanceof Map && status.get(id)?.state === 'name_taken';

  return (
    !!row &&
    !taken &&
    row.decision?.action !== 'move' &&
    (row.perServer || row.itemId === node.itemId) &&
    (state === 'ready' || state === 'missing')
  );
}

export function mayStart(
  view: SwarmVolumesView,
  node: ContainerSwarmNodeEntity,
  row: ContainerSwarmVolumeEntity,
): boolean {
  const status = view.status.get(node.itemId);
  const seen = status instanceof Map ? status.get(row.id) : undefined;

  return (
    !!row.placedAt &&
    mayStay(view, node, row.id) &&
    copyOf(view, row, node.itemId)?.state === 'ready' &&
    (row.kind === 'plugin' || (!!seen && !seen.held))
  );
}
