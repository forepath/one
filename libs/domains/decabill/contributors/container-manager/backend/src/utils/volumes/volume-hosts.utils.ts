import { serviceDefaultName } from '@forepath/decabill/backend/util-contributor-host';

import { UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { HostFailure, SwarmVolumeMeta, VolumeRow } from '../../types/swarm-volumes.types';
import type { SwarmPass, SwarmServer } from '../../types/swarms.types';

import { volumeScriptReason } from './volume-scripts.utils';

export function failure(result: { code: number | null; stderr?: string }): HostFailure {
  return {
    reason: volumeScriptReason(result.code),
    unreachable: result.code === UNREACHABLE_EXIT_CODE,
    error: (result.stderr ?? '').trim().split('\n').pop()?.slice(0, 300) || 'The server refused the command',
  };
}

export function metaOf(row: VolumeRow): SwarmVolumeMeta {
  return { id: row.id, stack: row.stackName, services: servicesOf(row), volume: row.key };
}

function servicesOf({ users }: Pick<VolumeRow, 'users'>): string[] {
  return [...new Set(users.map(({ stack, service }) => `${stack}_${service}`))];
}

export function isShared(row: Pick<VolumeRow, 'users'>): boolean {
  return servicesOf(row).length > 1;
}

/** In the swarm and able to start something. */
export function isJoined(node: ContainerSwarmNodeEntity): boolean {
  return !!node.dockerNodeId && node.state === 'ready';
}

/** Joined servers that can be reached. */
export function joinedServers(pass: SwarmPass): Array<{ node: ContainerSwarmNodeEntity; server: SwarmServer }> {
  return pass.nodes.filter(isJoined).flatMap((node) => {
    const server = pass.servers.get(node.itemId);

    return server ? [{ node, server }] : [];
  });
}

/** The name of the plan comes last: servers of the same plan would all be called the same. */
export function serverLabel(server: SwarmServer | null | undefined): string {
  const item = server?.item;

  return (
    (item && (item.displayName?.trim() || serviceDefaultName(item) || item.hostname?.trim())) ||
    server?.name ||
    'server'
  );
}
