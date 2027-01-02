import type { SwarmStackVolume } from '@decabill/container-manager-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  SwarmAffectedVolume,
  SwarmVolume,
  SwarmVolumeCopyState,
  SwarmVolumeKeptReason,
  SwarmVolumeKind,
  SwarmVolumeReason,
  SwarmVolumeState,
} from '../types/container-swarm-volumes.types';

function volumeStates(): Record<SwarmVolumeState, FpcTableState> {
  return {
    planned: {
      label: $localize`:@@container-manager-swarm-volumePlanned:No data yet`,
      tone: 'neutral',
      icon: 'calendar2-event',
    },
    question: {
      label: $localize`:@@container-manager-swarm-volumeQuestion:Needs a decision`,
      tone: 'warning',
      icon: 'question-circle',
    },
    copying: {
      label: $localize`:@@container-manager-swarm-volumeCopying:Data is being taken over`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    moving: {
      label: $localize`:@@container-manager-swarm-volumeMoving:Being moved`,
      tone: 'primary',
      icon: 'arrow-repeat',
    },
    ready: { label: $localize`:@@container-manager-swarm-volumeReady:Ready`, tone: 'success' },
    waiting: {
      label: $localize`:@@container-manager-swarm-volumeWaiting:Waits for its server`,
      tone: 'warning',
      icon: 'hourglass-split',
    },
    missing: { label: $localize`:@@container-manager-swarm-volumeMissing:Data is missing`, tone: 'danger' },
    outdated: { label: $localize`:@@container-manager-swarm-volumeOutdated:Data is outdated`, tone: 'danger' },
    failed: { label: $localize`:@@container-manager-swarm-stateFailed:Failed`, tone: 'danger' },
  };
}

/** Why a volume waits, asks or failed, and what helps. */
export function volumeReasonLabels(): Record<SwarmVolumeReason, string> {
  return {
    found_data: $localize`:@@container-manager-swarm-volumeReasonFound:Earlier data was found: choose what the volume starts with`,
    kept_data: $localize`:@@container-manager-swarm-volumeReasonKept:Data of an earlier volume was kept: choose what the volume starts with`,
    server_unchecked: $localize`:@@container-manager-swarm-volumeReasonUnchecked:A server could not be searched for earlier data`,
    searching: $localize`:@@container-manager-swarm-volumeReasonSearching:Earlier data is still being looked for`,
    new_image_volume: $localize`:@@container-manager-swarm-volumeReasonImage:The image keeps data in a folder that is new to Decabill`,
    per_server: $localize`:@@container-manager-swarm-volumeReasonPerServer:The service runs on every server and keeps separate data on each`,
    server_down: $localize`:@@container-manager-swarm-volumeReasonDown:The server with the data does not answer`,
    server_drained: $localize`:@@container-manager-swarm-volumeReasonDrained:The server with the data is drained`,
    server_left: $localize`:@@container-manager-swarm-volumeReasonLeft:The server with the data is not in the swarm`,
    folder_missing: $localize`:@@container-manager-swarm-volumeReasonGone:The folder with the data is gone`,
    folder_empty: $localize`:@@container-manager-swarm-volumeReasonEmpty:The folder with the data was emptied`,
    older_data: $localize`:@@container-manager-swarm-volumeReasonOlder:The data is older than what was there before, for example after a restored snapshot`,
    name_taken: $localize`:@@container-manager-swarm-volumeReasonName:Docker has another volume with this name on the server`,
    path_missing: $localize`:@@container-manager-swarm-volumeReasonPath:The path does not exist on the server`,
    guard_missing: $localize`:@@container-manager-swarm-volumeReasonGuard:The protection could not be set up on the server`,
    copy_failed: $localize`:@@container-manager-swarm-volumeReasonCopy:Taking over the data failed`,
    copy_in_use: $localize`:@@container-manager-swarm-volumeReasonCopyInUse:The earlier data is still in use. Stop the old service first (scale it to 0), then take the data over again`,
    no_space: $localize`:@@container-manager-swarm-volumeReasonSpace:The server has too little free space for a copy`,
    still_in_use: $localize`:@@container-manager-swarm-volumeReasonInUse:A container still uses the data on the old server`,
    restoring: $localize`:@@container-manager-swarm-volumeReasonRestoring:A backup is being restored`,
    deleting: $localize`:@@container-manager-swarm-volumeReasonDeleting:The data is being deleted`,
  };
}

/** State of a volume with its reason: `Waits for its server (The server with the data is drained)`. */
export function volumeState({ state, reason }: Pick<SwarmVolume, 'state' | 'reason'>): FpcTableState {
  if (reason === 'deleting') {
    return { label: volumeReasonLabels().deleting, tone: 'primary', icon: 'arrow-repeat' };
  }

  const entry = volumeStates()[state];
  const text = reason ? volumeReasonLabels()[reason] : undefined;

  return text ? { ...entry, label: `${entry.label} (${text})` } : entry;
}

export function volumeKindLabels(): Record<SwarmVolumeKind, string> {
  return {
    volume: $localize`:@@container-manager-swarm-volumeKindVolume:Volume`,
    bind: $localize`:@@container-manager-swarm-volumeKindBind:Folder on the server`,
    device: $localize`:@@container-manager-swarm-volumeKindDevice:Volume on a folder of the server`,
    plugin: $localize`:@@container-manager-swarm-volumeKindPlugin:Volume of another driver`,
  };
}

export function volumeCopyLabels(): Record<SwarmVolumeCopyState, string> {
  return {
    creating: $localize`:@@container-manager-swarm-copyCreating:being created`,
    ready: $localize`:@@container-manager-swarm-copyReady:in use`,
    missing: $localize`:@@container-manager-swarm-copyMissing:missing`,
    outdated: $localize`:@@container-manager-swarm-copyOutdated:outdated, does not start`,
    retired: $localize`:@@container-manager-swarm-copyRetired:outdated after a move, never starts`,
    deleting: $localize`:@@container-manager-swarm-copyDeleting:being deleted`,
  };
}

/** Where a volume is pinned and why. */
export function volumePinText(volume: SwarmVolume): string {
  const { key, perServer, placedAt, serverName } = volume;
  const services = volume.services.join(', ') || '-';

  if (perServer) {
    return $localize`:@@container-manager-swarm-pinPerServer:${key}:volume:: ${services}:services: keeps separate data on every server.`;
  }

  if (!serverName) {
    return $localize`:@@container-manager-swarm-pinOpen:${key}:volume:: ${services}:services: gets a server once the swarm has one that fits.`;
  }

  return placedAt
    ? $localize`:@@container-manager-swarm-pinData:${key}:volume:: ${services}:services: only runs on ${serverName}:server:, its data is there.`
    : $localize`:@@container-manager-swarm-pinPlanned:${key}:volume:: ${services}:services: only runs on ${serverName}:server:, its data will be there.`;
}

export function affectedVolumeText({ key, services, serverName }: SwarmAffectedVolume): string {
  const users = services.join(', ') || $localize`:@@container-manager-swarm-volumeUnused:not used`;

  return `${key}: ${users}${serverName ? ` (${serverName})` : ''}`;
}

/** Name of a volume with what it is, for volumes without a name of their own. */
export function stackVolumeTitle({ key, path, fromImage }: SwarmStackVolume): string {
  if (fromImage && path) return $localize`:@@container-manager-swarm-volumeFromImage:${path}:path: (from the image)`;

  return key;
}

/** Servers nobody could look at before the first start. */
export function uncheckedText({ unchecked }: Pick<SwarmVolume, 'unchecked'>): string | null {
  if (unchecked.length === 0) return null;

  const names = unchecked.map(({ serverName }) => serverName).join(', ');

  return $localize`:@@container-manager-swarm-volumeUncheckedServers:These servers do not answer and may have data of this volume, also newer data: ${names}:servers:. If one is back before the first start, Decabill looks there and asks again. After that it does not.`;
}

/** Kept data a volume cannot continue with: starting without it stays a decision. */
export function unusableDataText(data: ReadonlyArray<{ name: string; serverName: string }>): string | null {
  if (data.length === 0) return null;

  const names = data.map(({ name, serverName }) => `${name} (${serverName})`).join(', ');

  return $localize`:@@container-manager-swarm-volumeUnusable:This data was kept, but the volume cannot continue with it as it is: ${names}:data:. If you start empty, it stays where it is.`;
}

function keptReasonLabels(): Record<SwarmVolumeKeptReason, string> {
  return {
    in_use: $localize`:@@container-manager-swarm-keptInUse:It is still used`,
    restoring: $localize`:@@container-manager-swarm-keptRestoring:A backup is being restored into it`,
    changing: $localize`:@@container-manager-swarm-keptChanging:It is being changed, try again shortly`,
    unreachable: $localize`:@@container-manager-swarm-keptUnreachable:The server or its Docker does not answer`,
    outside: $localize`:@@container-manager-swarm-keptOutside:A link or a mount in its folder leads outside of it`,
    backup: $localize`:@@container-manager-swarm-keptBackup:A backup or restore is running on the server, try again when it is done`,
    deleting: $localize`:@@container-manager-swarm-keptDeleting:It is being deleted already. If its server does not answer, this goes on when it is back`,
    unconfirmed: $localize`:@@container-manager-swarm-keptUnconfirmed:The connection ended while the server was deleting. The data may be gone, the state of the volume shows it`,
    suspended: $localize`:@@container-manager-swarm-keptSuspended:The service of the server is suspended`,
    last_copy: $localize`:@@container-manager-swarm-keptLastCopy:The data in use is missing, empty or cannot be checked now, so this may be the only copy left`,
    unclear: $localize`:@@container-manager-swarm-keptUnclear:Docker could not say what uses it, so nothing was deleted. Try again`,
    set_aside: $localize`:@@container-manager-swarm-keptSetAside:Its folder was made again in the meantime. The data was not deleted and is in another folder now`,
    failed: $localize`:@@container-manager-swarm-keptFailed:The server could not delete all of it`,
  };
}

/** Why data was not deleted, with what uses it and where; undefined: another error. */
export function volumeKeptText(error: unknown): string | undefined {
  const body = (
    error as {
      error?: { code?: string; reason?: SwarmVolumeKeptReason; usedBy?: string | null; serverName?: string | null };
    } | null
  )?.error;
  const reason = body?.code === 'CONTAINER_SWARM_VOLUME_NOT_DELETED' && keptReasonLabels()[body.reason ?? 'failed'];

  if (!reason) return undefined;

  const details = [body?.usedBy, body?.serverName].filter(Boolean).join(', ');
  const text = details ? `${reason} (${details})` : reason;

  return $localize`:@@container-manager-swarm-notDeleted:Nothing was reported as deleted. ${text}:reason:.`;
}

const ERRORS = (): Record<string, string> => ({
  CONTAINER_SWARM_LOCAL_DATA: $localize`:@@container-manager-swarm-errorLocalData:Services with local data are affected. Confirm the change to go on.`,
  CONTAINER_SWARM_VOLUME_QUESTION: $localize`:@@container-manager-swarm-errorVolumeQuestion:A volume needs a decision first. Save again to choose.`,
  CONTAINER_SWARM_VOLUME_REPLICAS: $localize`:@@container-manager-swarm-errorVolumeReplicas:A service with local data can only run once: two containers on the same data would damage it.`,
  CONTAINER_SWARM_VOLUME_NOT_READY: $localize`:@@container-manager-swarm-errorVolumeNotReady:The data of the service is not ready. The Volumes tab shows the reason.`,
  CONTAINER_SWARM_VOLUME_IN_USE: $localize`:@@container-manager-swarm-errorVolumeInUse:The data is still in use. Scale its services to 0 first.`,
  CONTAINER_SWARM_VOLUME_SERVER_OFF: $localize`:@@container-manager-swarm-errorVolumeServerOff:The old server does not answer and could still write to its data. Switch it off, then confirm it.`,
  CONTAINER_SWARM_VOLUME_NOT_RESTORED: $localize`:@@container-manager-swarm-errorVolumeNotRestored:The data is not on this server. Restore it there from a backup first.`,
  CONTAINER_SWARM_VOLUME_CHANGED: $localize`:@@container-manager-swarm-errorVolumeChanged:The volume has changed in the meantime. Check it and decide again.`,
  CONTAINER_SWARM_VOLUME_RESTORED: $localize`:@@container-manager-swarm-errorVolumeRestored:Check what was restored, then confirm the move.`,
  CONTAINER_SWARM_VOLUME_OLDER: $localize`:@@container-manager-swarm-errorVolumeOlder:The restored data is older than the last known state. Confirm that it should be used.`,
});

/** Localized text of an error about local data; placement errors name the rule and keep the text of the API. */
export function volumeErrorText(code: string): string | undefined {
  return ERRORS()[code];
}
