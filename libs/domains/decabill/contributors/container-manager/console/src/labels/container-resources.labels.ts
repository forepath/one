import { formatBytes } from '@forepath/decabill/frontend/ui-server-resources';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { ContainerStatusKind } from '../types/container-manager-tab.types';
import type {
  ContainerManagerContainer,
  ContainerManagerNetwork,
  ContainerManagerOwner,
  ContainerManagerResourceType,
  ContainerManagerResourcesResponse,
} from '../types/container-manager.types';
import { containerStatusKind, isInternalNetwork } from '../utils/container-resources.utils';

const CONTAINER_STATE_ICONS: Record<ContainerStatusKind, string> = {
  running: 'play-fill',
  restarting: 'arrow-repeat',
  paused: 'pause-fill',
  stopped: 'stop-fill',
  unknown: 'question-circle',
};

export function resourceTypeTitles(): Record<ContainerManagerResourceType, string> {
  return {
    compose: $localize`:@@container-manager-groupCompose:Compose projects`,
    container: $localize`:@@container-manager-groupContainers:Containers`,
    image: $localize`:@@container-manager-groupImages:Images`,
    volume: $localize`:@@container-manager-groupVolumes:Volumes`,
    network: $localize`:@@container-manager-groupNetworks:Networks`,
  };
}

export function containerState(container: Pick<ContainerManagerContainer, 'state' | 'status'>): FpcTableState {
  const kind = containerStatusKind(container);
  const tones: Record<ContainerStatusKind, FpcBadgeTone> = {
    running: 'success',
    restarting: 'warning',
    paused: 'info',
    stopped: 'danger',
    unknown: 'neutral',
  };
  const labels: Record<ContainerStatusKind, string> = {
    running: $localize`:@@container-manager-statusRunning:Running`,
    restarting: $localize`:@@container-manager-statusRestarting:Restarting`,
    paused: $localize`:@@container-manager-statusPaused:Paused`,
    stopped: $localize`:@@container-manager-statusStopped:Stopped`,
    unknown: $localize`:@@container-manager-statusUnknown:Unknown`,
  };

  return { label: labels[kind], tone: tones[kind], icon: CONTAINER_STATE_ICONS[kind] };
}

/** Internal: no route out (Docker `internal` flag or the `none` network); external otherwise. */
export function networkReach(network: Pick<ContainerManagerNetwork, 'internal' | 'driver' | 'name'>): FpcTableState {
  return isInternalNetwork(network)
    ? { label: $localize`:@@container-manager-networkInternal:Internal`, tone: 'neutral', icon: 'lock' }
    : { label: $localize`:@@container-manager-networkExternal:External`, tone: 'info', icon: 'globe2' };
}

/** Why something cannot be changed here, because an add-on manages it. */
export function ownerTitle(owner: ContainerManagerOwner): string {
  if (owner.leftOver) {
    return $localize`:@@container-manager-leftOverTitle:Left over from ${owner.label}:module:, which does not know this project on this server any more. You can only remove it.`;
  }

  return $localize`:@@container-manager-ownedTitle:Managed by ${owner.label}:module:. Change it there.`;
}

/** Why a container cannot be changed here; null: it can. */
export function lockedTitle({ owner, swarm }: Pick<ContainerManagerContainer, 'owner' | 'swarm'>): string | null {
  if (owner) return ownerTitle(owner);

  return swarm
    ? $localize`:@@container-manager-swarm-errorTask:This container belongs to a swarm. Change its service there.`
    : null;
}

/** What the limits of the running containers add up to. */
export function hostLimitsText(host: ContainerManagerResourcesResponse['host']): string | null {
  if (!host || (host.limitedMemoryBytes === 0 && host.unlimitedCount === 0)) return null;

  const memory = $localize`:@@container-manager-hostLimits:Memory limits: ${formatBytes(host.limitedMemoryBytes)}:limited: of ${formatBytes(host.memoryBytes)}:total:`;

  return host.unlimitedCount > 0
    ? `${memory}, ${$localize`:@@container-manager-hostUnlimited:without a limit: ${host.unlimitedCount}:count:`}`
    : memory;
}

/** A limit next to the usage: `limit 1.5`, or `no limit`. */
export function limitText(value: string | null): string {
  return value === null
    ? $localize`:@@container-manager-noLimit:no limit`
    : $localize`:@@container-manager-limitValue:limit ${value}:value:`;
}

/** Where the files of a new project come from (`application-store:ghost@1.0.0`). */
export function originTitle(origin: string): string {
  const template = origin.replace(/^[^:]+:/, '').replace('@', ' ');

  return $localize`:@@container-manager-originTitle:Prefilled from the template ${template}:template:. Once saved, this is a normal compose project of the Containers add-on: the store does not update or manage it.`;
}
