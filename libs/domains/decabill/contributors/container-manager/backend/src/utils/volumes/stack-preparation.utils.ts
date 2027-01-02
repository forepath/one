import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { StackVolume, SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';

import { canContinue } from './kept-volumes.utils';
import { serverLabel } from './volume-hosts.utils';

type Question = Pick<ContainerSwarmVolumeEntity, 'state' | 'reason' | 'candidates'>;

/** Names the servers nobody could look at. */
export function uncheckedText(servers: ReadonlyArray<{ serverName: string }>): string {
  const names = servers.slice(0, 5).map(({ serverName }) => serverName.slice(0, 100));

  return names.length === 0
    ? ''
    : ` (could not be searched: ${names.join(', ')}${servers.length > names.length ? ', ...' : ''})`;
}

export function find(
  view: SwarmVolumesView,
  wanted: Pick<StackVolume, 'stackName' | 'key'>,
): ContainerSwarmVolumeEntity | undefined {
  return view.rows.find(({ stackName, key }) => stackName === wanted.stackName && key === wanted.key);
}

/** A new volume is not created while data waits that may belong to it. */
export function keptQuestion(
  pass: SwarmPass,
  view: SwarmVolumesView,
  wanted: StackVolume,
  kept: readonly ContainerSwarmVolumeEntity[],
): Partial<Question> {
  if (kept.length === 0) return {};

  return {
    state: 'question',
    reason: 'kept_data',
    candidates: kept.map((row) => {
      // Global services have it on several servers: one of them stands for all.
      const itemId =
        row.itemId ??
        view.copies.find((copy) => copy.volumeId === row.id && copy.state !== 'retired')?.itemId ??
        row.candidates[0]?.itemId ??
        pass.manager.node.itemId;

      return {
        itemId,
        serverName: row.serverName ?? serverLabel(pass.servers.get(itemId)),
        source: `volume:${row.id}`,
        bytes: null,
        name: [row.stackName, row.key].filter(Boolean).join(' / '),
        ...(canContinue(row, wanted.users[0]?.stack ?? '', wanted) ? {} : { usable: false as const }),
      };
    }),
  };
}
