import { GVISOR_ISOLATION_LEVELS, ISOLATION_LEVEL_RANK, ISOLATION_LEVELS } from '../constants/isolation.constants';
import type { GvisorIsolationLevel, HostIsolationCapabilitiesDto, IsolationLevel } from '../types/isolation.types';

export function isIsolationLevel(value: unknown): value is IsolationLevel {
  return typeof value === 'string' && (ISOLATION_LEVELS as readonly string[]).includes(value);
}

/** Whether a level runs on gVisor (`sandboxed`, `sandboxed-kvm`). */
export function isGvisorIsolationLevel(level: IsolationLevel): level is GvisorIsolationLevel {
  return (GVISOR_ISOLATION_LEVELS as readonly string[]).includes(level);
}

/** Whether a level runs the workload as a KVM microVM (launcher container of the microVM image). */
export function isMicrovmIsolationLevel(level: IsolationLevel): level is 'microvm' {
  return level === 'microvm';
}

/**
 * Whether a level depends on more than Docker's default runtime (gVisor or a microVM). Such environments get
 * their runtime pinned explicitly, report runtime failures and are never retried on a weaker level.
 */
export function isEnhancedIsolationLevel(level: IsolationLevel): level is GvisorIsolationLevel | 'microvm' {
  return isGvisorIsolationLevel(level) || isMicrovmIsolationLevel(level);
}

/** Isolation level persisted for an environment; rows created before isolation levels are `standard`. */
export function effectiveIsolationLevel(stored: string | null | undefined): IsolationLevel {
  return isIsolationLevel(stored) ? stored : 'standard';
}

/** Ready levels, strongest first. */
export function availableIsolationLevels(levels: HostIsolationCapabilitiesDto['levels']): IsolationLevel[] {
  return [...ISOLATION_LEVELS]
    .filter((level) => levels[level]?.state === 'ready')
    .sort((a, b) => ISOLATION_LEVEL_RANK[b] - ISOLATION_LEVEL_RANK[a]);
}

/**
 * Strongest ready level. The standard (runc) floor is mandatory: when it is not ready the host
 * cannot run environments at all and no level is recommended, even if gVisor would work.
 */
export function strongestAvailableIsolationLevel(
  levels: HostIsolationCapabilitiesDto['levels'],
): IsolationLevel | null {
  if (levels.standard?.state !== 'ready') {
    return null;
  }

  return availableIsolationLevels(levels)[0] ?? null;
}
