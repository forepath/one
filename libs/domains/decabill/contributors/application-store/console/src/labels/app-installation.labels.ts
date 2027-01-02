import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  AppInstallation,
  AppInstallationStatus,
  AppInstallationStatusCode,
  AppOperation,
  AppOperationKind,
  BadgeTone,
  ReasonText,
} from '../types/application-store.types';
import { isSettling } from '../utils/app-store-targets.utils';

import { targetLabels } from './app-store-catalog.labels';

export function installationStatusLabels(): Record<AppInstallationStatus, string> {
  return {
    waiting: $localize`:@@application-store-statusWaiting:Waiting`,
    queued: $localize`:@@application-store-statusQueued:Queued`,
    installing: $localize`:@@application-store-statusInstalling:Installing`,
    running: $localize`:@@application-store-statusRunning:Running`,
    degraded: $localize`:@@application-store-statusDegraded:Needs attention`,
    stopped: $localize`:@@application-store-statusStopped:Stopped`,
    updating: $localize`:@@application-store-statusUpdating:Updating`,
    removing: $localize`:@@application-store-statusRemoving:Removing`,
    failed: $localize`:@@application-store-statusFailed:Failed`,
  };
}

export function installationStatusTone(status: AppInstallationStatus): BadgeTone {
  switch (status) {
    case 'running':
      return 'success';
    case 'degraded':
    case 'stopped':
      return 'warning';
    case 'failed':
      return 'danger';
    case 'waiting':
    case 'queued':
    case 'installing':
    case 'updating':
    case 'removing':
      return 'info';
  }
}

/** Statuses during which an operation is in progress (polling, actions locked). */
export function isBusyStatus(status: AppInstallationStatus): boolean {
  return ['queued', 'installing', 'updating', 'removing'].includes(status);
}

/** Status column of the installation lists. */
export function installationState({ status }: Pick<AppInstallation, 'status'>): FpcTableState {
  return {
    label: installationStatusLabels()[status],
    tone: installationStatusTone(status),
    ...(status === 'waiting' ? { icon: 'pause-circle' } : isBusyStatus(status) ? { icon: 'hourglass-split' } : {}),
  };
}

/** Where an installation runs: `Server: web-1` or `Swarm: production`. */
export function installationPlaceText({ swarm, serverName }: Pick<AppInstallation, 'swarm' | 'serverName'>): string {
  const label = targetLabels()[swarm ? 'swarm' : 'server'];
  const name = swarm ? swarm.name : serverName;

  return name ? `${label}: ${name}` : label;
}

/** Reasons of a status; undefined for a code the console does not know. */
function statusCodeText(
  code: string,
  counts?: { running: number; wanted: number },
  unchecked: readonly string[] = [],
): string | undefined {
  switch (code as AppInstallationStatusCode | 'replaced') {
    case 'waiting_swarm':
      return $localize`:@@application-store-reasonWaitingSwarm:Waits until the swarm runs.`;
    case 'waiting_store':
      return $localize`:@@application-store-reasonWaitingStore:Waits for a server with the Application Store.`;
    case 'waiting_suspended':
      return $localize`:@@application-store-reasonWaitingSuspended:Waits because the servers with the Application Store are suspended.`;
    case 'waiting_volumes':
      return unchecked.length > 0
        ? $localize`:@@application-store-reasonWaitingVolumesServers:Waits for your decision about a volume, because ${unchecked.join(', ')}:servers: could not be searched for earlier data. Start the server, or decide without it.`
        : $localize`:@@application-store-reasonWaitingVolumes:Waits for your decision about a volume.`;
    case 'waiting_server':
      return $localize`:@@application-store-reasonWaitingServer:Waits for the server that has its data.`;
    case 'waiting_deploy':
      return $localize`:@@application-store-reasonWaitingDeploy:Is about to be deployed.`;
    case 'services_missing':
      return counts
        ? $localize`:@@application-store-reasonServicesMissing:Only ${counts.running}:running: of ${counts.wanted}:wanted: containers run.`
        : undefined;
    case 'services_down':
      return $localize`:@@application-store-reasonServicesDown:No container runs.`;
    case 'web_entry_missing':
      return $localize`:@@application-store-reasonEntryMissing:Runs, but its web address is not reachable: the swarm has no entry server.`;
    case 'web_entry_problem':
      return $localize`:@@application-store-reasonEntryProblem:Runs, but its web address may not be reachable: the entry server has a problem.`;
    case 'deploy_failed':
      return $localize`:@@application-store-reasonDeployFailed:Could not be deployed.`;
    case 'step_failed':
      return $localize`:@@application-store-reasonStepFailed:A step of the change failed.`;
    case 'rolled_back':
      return $localize`:@@application-store-reasonRolledBack:The update failed. The previous version runs again.`;
    case 'rollback_failed':
      return $localize`:@@application-store-reasonRollbackFailed:The update failed, and the previous version could not be restored.`;
    case 'data_not_deleted':
      return $localize`:@@application-store-reasonDataNotDeleted:Was removed, but its data could not be deleted. Remove it again.`;
    case 'failed':
      return $localize`:@@application-store-reasonFailed:The change failed.`;
    case 'replaced':
      return $localize`:@@application-store-reasonReplaced:Was replaced by a newer change before it was finished.`;
    default:
      return undefined;
  }
}

function reasonText(text: string | undefined, message: string | null): ReasonText | null {
  if (text) return { text, detail: message && message !== text ? message : null };

  return message ? { text: message, detail: null } : null;
}

/** Why an installation has its status (null: nothing to say). */
export function installationReason(
  row: Pick<AppInstallation, 'statusCode' | 'statusMessage' | 'runningCount' | 'containerCount'> &
    Partial<Pick<AppInstallation, 'swarm'>>,
): ReasonText | null {
  const counts = { running: row.runningCount, wanted: row.containerCount };

  return reasonText(
    row.statusCode ? statusCodeText(row.statusCode, counts, row.swarm?.uncheckedServers) : undefined,
    row.statusMessage,
  );
}

export function operationReason({ errorCode, error }: Pick<AppOperation, 'errorCode' | 'error'>): ReasonText | null {
  return reasonText(errorCode ? statusCodeText(errorCode) : undefined, error);
}

/** Volumes of an installation that wait for a decision (null: none). */
export function openVolumesText({ swarm }: Pick<AppInstallation, 'swarm'>): string | null {
  if (!swarm?.openVolumes) return null;

  return swarm.openVolumes === 1
    ? $localize`:@@application-store-openVolume:Decide about a volume`
    : $localize`:@@application-store-openVolumes:Decide about ${swarm.openVolumes}:count: volumes`;
}

/** What happens to the attempt that runs right now (null: nothing is replaced). */
export function settlingText(
  row: Pick<AppInstallation, 'pendingOperation'>,
  action: 'change' | 'redeploy' | 'remove',
): string | null {
  if (!isSettling(row)) return null;

  if (action === 'remove') {
    return $localize`:@@application-store-settlingRemove:The application is still starting. Removing it ends the running attempt.`;
  }

  return action === 'change' && row.pendingOperation?.kind === 'update'
    ? $localize`:@@application-store-settlingUpdate:The update is still running and waits for its containers. Saving ends this attempt and starts the update again with the new settings.`
    : $localize`:@@application-store-settlingChange:The application is still starting. This change ends the running attempt and starts a new one.`;
}

export function operationLabels(): Record<AppOperationKind, string> {
  return {
    install: $localize`:@@application-store-opInstall:Installation`,
    update: $localize`:@@application-store-opUpdate:Update`,
    reconfigure: $localize`:@@application-store-opReconfigure:Settings change`,
    redeploy: $localize`:@@application-store-opRedeploy:Redeployment`,
    uninstall: $localize`:@@application-store-opUninstall:Removal`,
  };
}
