import type { SwarmVolumeDto, SwarmVolumeQuestionDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { SwarmServer } from '../../types/swarms.types';

import { foundData, uncheckedServers } from './found-data.utils';
import { serviceNames } from './volume-answers.utils';
import { serverLabel } from './volume-hosts.utils';
import { volumeDirectory } from './volume-names.utils';

export function toVolumeDto(
  row: ContainerSwarmVolumeEntity,
  copies: readonly ContainerSwarmVolumeCopyEntity[],
  servers: ReadonlyMap<string, SwarmServer>,
  nodes: readonly ContainerSwarmNodeEntity[],
): SwarmVolumeDto {
  const own = copies.filter(({ volumeId }) => volumeId === row.id);

  return {
    id: row.id,
    stack: row.stackName || null,
    key: row.key,
    kind: row.kind,
    path: row.path,
    directory: volumeDirectory(row.id),
    fromImage: row.fromImage,
    perServer: row.perServer,
    services: serviceNames(row.users),
    itemId: row.itemId,
    serverName: row.serverName,
    state: row.state,
    reason: row.reason,
    candidates: foundData(row.candidates),
    unchecked: uncheckedServers(row.candidates),
    question: openQuestion(row, own, nodes),
    placedAt: row.placedAt?.toISOString() ?? null,
    copies: own.map(({ itemId, state, seenAt, restoredAt, backupAt }) => ({
      itemId,
      serverName: servers.has(itemId)
        ? serverLabel(servers.get(itemId))
        : itemId === row.itemId
          ? row.serverName
          : null,
      state,
      seenAt: seenAt?.toISOString() ?? null,
      restoredAt: restoredAt?.toISOString() ?? null,
      backupAt: backupAt?.toISOString() ?? null,
    })),
  };
}

/** What the customer has to decide, and for which servers. */
function openQuestion(
  row: ContainerSwarmVolumeEntity,
  copies: readonly ContainerSwarmVolumeCopyEntity[],
  nodes: readonly ContainerSwarmNodeEntity[],
): SwarmVolumeQuestionDto | null {
  const { state, reason } = row;
  const candidates = foundData(row.candidates);

  // Without a service nothing starts: the stack comes back, or the entry goes.
  if (!row.placedAt && row.users.length === 0) return null;

  const open = state === 'missing' || state === 'outdated' || state === 'question';

  if (row.decision || (!open && !(state === 'failed' && candidates.length > 0))) return null;

  const itemIds =
    state === 'missing' || state === 'outdated'
      ? copies
          .filter(
            (copy) =>
              copy.state === state &&
              (row.perServer ? nodes.some(({ itemId }) => itemId === copy.itemId) : copy.itemId === row.itemId),
          )
          .map(({ itemId }) => itemId)
      : candidates.map(({ itemId }) => itemId);

  return {
    state,
    reason,
    itemIds: [...new Set(itemIds)].sort(),
    unchecked: [...new Set(uncheckedServers(row.candidates).map(({ itemId }) => itemId))].sort(),
  };
}
