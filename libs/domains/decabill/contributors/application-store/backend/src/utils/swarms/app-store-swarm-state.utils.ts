import type { OwnedStackInfo, SwarmInfo } from '@decabill/container-manager-api';

import { WAITING_MESSAGES } from '../../constants/app-store-swarm-operations.constants';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type { SwarmFacts } from '../../types/app-store-swarm-operation.types';
import type { SwarmAppHealth, SwarmAppStatus } from '../../types/app-store-swarm-operation.types';

import { healthOf, missingSentence, statusOf, volumesSentence } from './app-store-swarm-operation.utils';
import { hasWebAddress } from './app-store-web-cleanups.utils';

/** Of an application whose data could not be deleted only that is left: nothing that could run, and the hint stays. */
export function isCollected({
  status,
  statusCode,
  lastDeployedAt,
}: Pick<AppStoreSwarmInstallation, 'status' | 'statusCode' | 'lastDeployedAt'>): boolean {
  return !!lastDeployedAt && statusCode !== 'data_not_deleted' && ['running', 'degraded', 'stopped'].includes(status);
}

/** No manager can be asked; what runs keeps running. */
export function isOutOfReach({ state }: Pick<SwarmInfo, 'state'>): boolean {
  return state === 'unreachable' || state === 'recovering';
}

export function blockedBy(stack: OwnedStackInfo): { code: keyof typeof WAITING_MESSAGES; message?: string } {
  return stack.openVolumes > 0
    ? { code: 'waiting_volumes', message: volumesSentence(stack.uncheckedServers) }
    : { code: 'waiting_server', ...(stack.error ? { message: sentence(stack.error).slice(0, 500) } : {}) };
}

export function stateOf(
  installation: AppStoreSwarmInstallation,
  { runtime, stacks, entry }: SwarmFacts,
  { settled, failure }: { settled?: boolean; failure?: string } = {},
): { health: SwarmAppHealth; status: SwarmAppStatus } {
  const services = runtime.get(installation.project) ?? [];
  // What ends over and over runs for some seconds every time. After a change that was waited for already.
  const health = healthOf(
    settled ? services : services.map((service) => (service.unsteady ? { ...service, running: 0 } : service)),
  );
  const broken = entry?.state === 'problem';
  const status = statusOf(health, {
    openVolumes: stacks.get(installation.id)?.openVolumes ?? 0,
    uncheckedServers: stacks.get(installation.id)?.uncheckedServers,
    web: !hasWebAddress(installation)
      ? 'ok'
      : !entry?.servers.length
        ? 'missing'
        : broken || installation.webError
          ? 'problem'
          : 'ok',
    webError: !broken
      ? installation.webError
      : entry?.problem === 'unreachable'
        ? 'The server that receives them cannot be reached.'
        : null,
  });

  if (!failure || status.statusCode === 'waiting_volumes') return { health, status };

  return {
    health,
    status:
      status.status === 'running'
        ? { status: 'degraded', statusCode: 'services_missing', statusMessage: failure.slice(0, 500) }
        : ['services_missing', 'services_down'].includes(status.statusCode ?? '')
          ? { ...status, statusMessage: failure.slice(0, 500) }
          : status,
  };
}

export function lateSentence(health: SwarmAppHealth): string {
  return health.missing.length > 0
    ? missingSentence(health)
    : 'The containers of the application start over and over again.';
}

export function rollbackFailed(version: string, reason: string, error: string): string {
  return `The update failed, and version ${version} could not be restored. Reason of the failure: ${reason} Reason now: ${sentence(error)}`;
}

/** Messages of Docker and of other parts end without a full stop. */
export function sentence(text: string): string {
  const trimmed = text.trim();

  return !trimmed || /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
