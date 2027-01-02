import { MICROVM_PROTOCOL_LABEL } from '@forepath/agenstra/backend/util-microvm-bridge';
import type Docker = require('dockerode');

import {
  AGENT_ENVIRONMENT_IMAGE_LABEL,
  AGENT_ENVIRONMENT_IMAGE_LABEL_VERSION,
  AGENT_ENVIRONMENT_MOUNT_TARGET,
} from '../constants/agent-environment.constants';
import { MICROVM_GUEST_ROOT } from '../constants/microvm.constants';

/**
 * MicroVM workers (images carrying {@link MICROVM_PROTOCOL_LABEL}) keep the workload's filesystem below
 * {@link MICROVM_GUEST_ROOT}: their volumes, the managed environment file and archive paths live there.
 */
export function guestRootForLabels(labels: Record<string, string> | null | undefined): string {
  return labels?.[MICROVM_PROTOCOL_LABEL] ? MICROVM_GUEST_ROOT : '';
}

export function labelsSupportEnvironmentMount(labels: Record<string, string> | null | undefined): boolean {
  return labels?.[AGENT_ENVIRONMENT_IMAGE_LABEL] === AGENT_ENVIRONMENT_IMAGE_LABEL_VERSION;
}

export function isEnvironmentMountTarget(target: string | undefined): boolean {
  return (
    target === AGENT_ENVIRONMENT_MOUNT_TARGET || target === `${MICROVM_GUEST_ROOT}${AGENT_ENVIRONMENT_MOUNT_TARGET}`
  );
}

export function findEnvironmentMount(
  inspectInfo: Pick<Docker.ContainerInspectInfo, 'Mounts'>,
): Docker.ContainerInspectInfo['Mounts'][number] | undefined {
  return (inspectInfo.Mounts ?? []).find(
    (mount) => mount.Type === 'volume' && isEnvironmentMountTarget(mount.Destination) && !!mount.Name,
  );
}

export function buildEnvironmentMount(volumeName: string, guestRoot = ''): Docker.MountSettings {
  // Writable so the manager can putArchive into it; the image keeps the directory root-only (0700)
  // and the file is written root-owned 0600, so the unprivileged agent user cannot read or modify it.
  return {
    Type: 'volume',
    Source: volumeName,
    Target: `${guestRoot}${AGENT_ENVIRONMENT_MOUNT_TARGET}`,
    ReadOnly: false,
  };
}
