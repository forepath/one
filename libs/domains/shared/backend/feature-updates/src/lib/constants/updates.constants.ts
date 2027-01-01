import { defineJobTarget } from '@forepath/shared/backend/util-queue';

import type { UpdatesModuleOptions } from '../interfaces/updates-module.options';
import type { UpdateCheckJobPayload } from '../interfaces/updates.interfaces';

export const UPDATES_MODULE_OPTIONS = Symbol('UPDATES_MODULE_OPTIONS');

export const UPDATE_CHECK_JOB_NAME = 'update-check';

/** Apart from the job itself, because the job calls the service that starts it. */
export const updateCheckTarget = defineJobTarget<UpdateCheckJobPayload>({
  name: 'update-check',
  unitName: UPDATE_CHECK_JOB_NAME,
  queue: 'maintenance',
  id: ({ scopeKey, triggeredAt }) => ['updates', scopeKey, triggeredAt],
});

/** A stopped service stays in the list for a day, so that it does not disappear unnoticed. */
export const INSTANCE_HEARTBEAT_TTL_SECONDS = 24 * 60 * 60;

/** One missed check can be a restart or a slow network. */
export const MISSED_CHECKS_UNTIL_UNREACHABLE = 3;

export const DEFAULT_HEARTBEAT_INTERVAL_MS = 60_000;

export const UPDATE_CHECK_GITHUB_TOKEN_ENV = 'UPDATE_CHECK_GITHUB_TOKEN';

export function resolveUpdatesKeyPrefix(applicationId?: UpdatesModuleOptions['applicationId']): string {
  return applicationId ?? 'updates';
}

export function buildUpdatesReleaseKey(keyPrefix: string): string {
  return `${keyPrefix}:updates:release`;
}

export function buildUpdatesInstanceKey(keyPrefix: string, instanceId: string): string {
  return `${keyPrefix}:updates:instance:${instanceId}`;
}

export function buildUpdatesInstanceScanPattern(keyPrefix: string): string {
  return `${keyPrefix}:updates:instance:*`;
}

export function buildUpdatesCheckJobKey(keyPrefix: string): string {
  return `${keyPrefix}:updates:check-job`;
}
