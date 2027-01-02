import { DEFAULT_HEARTBEAT_INTERVAL_MS, MISSED_CHECKS_UNTIL_UNREACHABLE } from '../constants/updates.constants';
import type { ServiceInstanceRecord, ServiceState, StoredServiceInstance } from '../interfaces/updates.interfaces';

const UNREACHABLE_AFTER_MS = MISSED_CHECKS_UNTIL_UNREACHABLE * DEFAULT_HEARTBEAT_INTERVAL_MS;

/** A service that is asked by us counts its missed checks. All others report by themselves, until they stop. */
function isUnreachable(record: StoredServiceInstance, now: number): boolean {
  return record.missedChecks === undefined
    ? now - Date.parse(record.lastHeartbeatAt) > UNREACHABLE_AFTER_MS
    : record.missedChecks >= MISSED_CHECKS_UNTIL_UNREACHABLE;
}

function resolveServiceState(record: StoredServiceInstance, now: number): ServiceState {
  if (isUnreachable(record, now)) return 'unreachable';

  if (record.reportsState === false || !record.lastHeartbeatAt) return 'unknown';

  const isLimited = !!record.problem || Object.values(record.dependencies).includes('degraded');

  return isLimited ? 'limited' : 'online';
}

/** The state of a service as every page shows it, so that they cannot contradict each other. */
export function withServiceState(record: StoredServiceInstance, now = Date.now()): ServiceInstanceRecord {
  const state = resolveServiceState(record, now);

  return {
    ...record,
    state,
    unreachableSince: state === 'unreachable' ? (record.missedSince ?? record.lastHeartbeatAt) : null,
  };
}

/** Stopped services stay visible for a day, but they are not part of the running installation. */
export function isRunning({ state }: Pick<ServiceInstanceRecord, 'state'>): boolean {
  return state !== 'unreachable';
}
