import { ISOLATION_LEVEL_RANK, ISOLATION_LEVELS } from '../constants/isolation.constants';
import type {
  AgentIsolationSelectionDto,
  HostIsolationCapabilitiesDto,
  IsolationResolution,
} from '../types/isolation.types';

import { isIsolationLevel, strongestAvailableIsolationLevel } from './isolation-levels.utils';
import { IsolationResolutionError } from './isolation-resolution-error.utils';

/**
 * Validate an isolation request against the current host capabilities.
 * - Omitted level resolves to the recommendation (strongest ready level).
 * - An explicit level must be ready; it is never silently replaced by another level.
 * - A capability revision, when supplied, must match the current one (stale forms are rejected).
 */
export function resolveIsolationRequest(
  capabilities: Pick<HostIsolationCapabilitiesDto, 'revision' | 'levels'>,
  request: { isolationLevel?: unknown; capabilityRevision?: unknown },
): IsolationResolution {
  const requested = request.isolationLevel;

  if (requested !== undefined && requested !== null && !isIsolationLevel(requested)) {
    throw new IsolationResolutionError(
      'invalid-level',
      `Isolation level must be one of: ${ISOLATION_LEVELS.join(', ')}`,
    );
  }

  const automaticSelection = strongestAvailableIsolationLevel(capabilities.levels);

  if (!automaticSelection) {
    throw new IsolationResolutionError(
      'host-not-runnable',
      'This agent manager host cannot run environments: the standard Docker (runc) baseline is not available',
    );
  }

  const revision = request.capabilityRevision;

  if (revision !== undefined && revision !== null && revision !== '' && revision !== capabilities.revision) {
    throw new IsolationResolutionError(
      'stale-revision',
      'The isolation capabilities of this workspace changed since the form was opened. Review the isolation level and try again.',
    );
  }

  if (!isIsolationLevel(requested)) {
    return { level: automaticSelection, automaticSelection, selectionSource: 'automatic' };
  }

  if (capabilities.levels[requested]?.state !== 'ready') {
    throw new IsolationResolutionError(
      'level-unavailable',
      `Isolation level '${requested}' is not available on this agent manager host`,
    );
  }

  return {
    level: requested,
    automaticSelection,
    selectionSource:
      ISOLATION_LEVEL_RANK[requested] < ISOLATION_LEVEL_RANK[automaticSelection] ? 'user-override' : 'user-confirmed',
  };
}

function optionalString(value: unknown, maxLength: number): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : null;
}

/**
 * Build the persisted selection record. Only the selecting user id is taken from the (controller
 * supplied) input; every other field is derived from the resolution so callers cannot forge it.
 */
export function buildIsolationSelection(
  resolution: IsolationResolution,
  capabilityRevision: string,
  input?: unknown,
  now: Date = new Date(),
): AgentIsolationSelectionDto {
  const selectedBy =
    input && typeof input === 'object' ? optionalString((input as Record<string, unknown>)['selectedBy'], 255) : null;

  return {
    automaticSelection: resolution.automaticSelection,
    effectiveSelection: resolution.level,
    selectionSource: resolution.selectionSource,
    selectedBy,
    selectedAt: now.toISOString(),
    capabilityRevision,
  };
}
