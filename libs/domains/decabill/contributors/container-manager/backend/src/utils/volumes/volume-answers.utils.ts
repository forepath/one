import { createHash } from 'node:crypto';

import { MAX_SWARM_STACK_VOLUMES } from '@decabill/container-manager-api';
import { ConflictException } from '@nestjs/common';

import {
  MAX_SWARM_VOLUMES,
  SWARM_VOLUME_CHANGED_CODE,
  SWARM_VOLUME_NOT_READY_CODE,
  SWARM_VOLUME_RESTORED_CODE,
} from '../../constants/container-swarm-volumes.constants';
import { SWARM_LIMIT_REACHED_CODE } from '../../constants/container-swarm.constants';
import type { SwarmRestoredVolumeDto, SwarmVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { StackVolume, SwarmVolumePatch } from '../../types/swarm-volumes.types';

import { mayHaveData } from './kept-volumes.utils';

export function isoTime(seconds: number | null): string | null {
  return seconds === null ? null : new Date(seconds * 1000).toISOString();
}

/** Short stand-in for exactly these things in this state, in any order. */
export function confirmation(parts: readonly string[]): string {
  return createHash('sha256')
    .update(JSON.stringify([...parts].sort()))
    .digest('hex')
    .slice(0, 32);
}

/** The customer has seen how old the data is before the service starts on it. */
export function assertRestoreConfirmed(volumes: SwarmRestoredVolumeDto[], confirm: string | undefined): void {
  const expected = confirmation(
    volumes.map((volume) => JSON.stringify([volume.id, volume.restoredAt, volume.backupAt])),
  );

  if (confirm === expected) return;

  const text = volumes
    .map(({ key, restoredAt, backupAt }) =>
      [key, `restored ${restoredAt ?? 'at an unknown time'}`, ...(backupAt ? [`backup of ${backupAt}`] : [])].join(
        ', ',
      ),
    )
    .join('; ')
    .slice(0, 500);

  throw new ConflictException({
    message: `Everything written after the backup is lost: ${text}. Confirm to go on`,
    code: SWARM_VOLUME_RESTORED_CODE,
    confirm: expected,
    volumes,
  });
}

export function assertVolumeLimit(
  rows: readonly ContainerSwarmVolumeEntity[],
  stack: string,
  wanted: number,
  added: number,
): void {
  const others = rows.filter(({ users }) => users.some((user) => user.stack !== stack)).length;

  if (others + wanted <= MAX_SWARM_STACK_VOLUMES && rows.length + added <= MAX_SWARM_VOLUMES) return;

  throw new ConflictException({
    message: `A swarm can have at most ${MAX_SWARM_STACK_VOLUMES} volumes with local data in use, and ${MAX_SWARM_VOLUMES} with the kept ones`,
    code: SWARM_LIMIT_REACHED_CODE,
  });
}

export function changedVolume(
  { key }: Pick<ContainerSwarmVolumeEntity, 'key'>,
  current?: SwarmVolumeDto,
): ConflictException {
  return new ConflictException({
    message: `The volume ${key} has changed meanwhile: look at it again before you decide`,
    code: SWARM_VOLUME_CHANGED_CODE,
    ...(current ? { volumes: [current] } : {}),
  });
}

export function notReady(message: string): ConflictException {
  return new ConflictException({ message, code: SWARM_VOLUME_NOT_READY_CODE });
}

/** Also data that is being taken over: its server may be gone before that is done. */
export function mayMove({ placedAt, decision }: ContainerSwarmVolumeEntity): boolean {
  return !!placedAt || decision?.action === 'take_over';
}

/** Earlier data is looked for once more. Until then a volume that may have some is not taken for a new one. */
export function searchedAgain(row: ContainerSwarmVolumeEntity): SwarmVolumePatch {
  return mayHaveData(row)
    ? { state: 'planned', reason: 'searching', candidates: [], decision: null }
    : { state: 'planned', reason: null, candidates: [], decision: null };
}

/** Everything a plan was made of: who uses which data, and what happens with it. */
export function basisOf(rows: readonly ContainerSwarmVolumeEntity[]): string {
  return JSON.stringify(
    rows
      .map((row) => [
        row.id,
        row.stackName,
        row.key,
        row.kind,
        row.perServer,
        row.itemId,
        mayHaveData(row),
        row.decision?.action ?? null,
        row.users.map(({ stack, service, target }) => [stack, service, target]),
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

export function isSame(row: ContainerSwarmVolumeEntity, volume: StackVolume): boolean {
  return row.stackName === volume.stackName && row.key === volume.key;
}

export function serviceNames(users: ContainerSwarmVolumeEntity['users']): string[] {
  return [...new Set(users.map(({ stack, service }) => `${stack}_${service}`))];
}
