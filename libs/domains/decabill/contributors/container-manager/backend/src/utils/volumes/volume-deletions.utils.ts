import { ConflictException } from '@nestjs/common';

import {
  SWARM_VOLUME_NOT_DELETED_CODE,
  type SwarmVolumeKeptReason,
} from '../../constants/container-swarm-volumes.constants';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { DeletedCopy } from '../../types/swarm-volumes.types';

import { foundData } from './found-data.utils';

const KEPT_TEXTS: Readonly<Record<SwarmVolumeKeptReason, string>> = {
  in_use: 'it is still used',
  restoring: 'a backup is being restored into it',
  backup: 'a backup or a restore is running on the server: try again when it is done',
  changing: 'it is being changed',
  deleting: 'it is being deleted already; if its server does not answer, this goes on when it is back',
  unconfirmed:
    'the connection ended while the server was deleting, so the data may be gone: the state of the volume shows it',
  suspended: 'the service of the server is suspended',
  last_copy: 'the data in use is missing, empty or cannot be checked now, so this may be the only copy left',
  unreachable: 'the server or its Docker does not answer',
  outside: 'a link or a mount in its folder leads outside of it',
  unclear: 'Docker could not say what uses it, and nothing was deleted: try again',
  set_aside: 'its folder was made again meanwhile, so the data is in another folder now',
  failed: 'the server could not delete all of it',
};

/** Server on which the open decision left data, or may have: taken over in part, or restored for a move. */
export function begunOn({ decision }: ContainerSwarmVolumeEntity): string[] {
  return decision?.action === 'take_over' || (decision?.action === 'move' && decision.data === 'restored')
    ? [decision.itemId]
    : [];
}

/** Servers on which data was being taken over, or to which it was being moved. */
export function begunCopies(
  row: ContainerSwarmVolumeEntity,
  copies: readonly ContainerSwarmVolumeCopyEntity[],
): DeletedCopy[] {
  const { decision, itemId: old } = row;

  if (decision?.action !== 'take_over' && decision?.action !== 'move') return [];

  const servers = row.perServer ? foundData(row.candidates).map(({ itemId }) => itemId) : [decision.itemId];

  if (decision.action === 'move' && old) servers.push(old);

  return [...new Set(servers)]
    .filter((itemId) => !copies.some((copy) => copy.itemId === itemId))
    .map((itemId) => ({ id: null, itemId, state: 'creating' }));
}

export function keptReasonOf(error: unknown): SwarmVolumeKeptReason | undefined {
  return error instanceof ConflictException
    ? (error.getResponse() as { reason?: SwarmVolumeKeptReason }).reason
    : undefined;
}

export function notDeleted(
  { key }: Pick<ContainerSwarmVolumeEntity, 'key'>,
  reason: SwarmVolumeKeptReason,
  user?: string | null,
  serverName?: string | null,
): ConflictException {
  const details = [user && (reason === 'set_aside' ? user : `by ${user}`), serverName && `on the server ${serverName}`]
    .filter(Boolean)
    .join(' ');

  return new ConflictException({
    message: `The volume ${key} was not deleted: ${KEPT_TEXTS[reason]}${details ? ` (${details})` : ''}`,
    code: SWARM_VOLUME_NOT_DELETED_CODE,
    reason,
    usedBy: user ?? null,
    serverName: serverName ?? null,
  });
}
