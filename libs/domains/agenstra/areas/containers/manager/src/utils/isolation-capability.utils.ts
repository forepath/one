import {
  availableIsolationLevels,
  type HostIsolationCapabilitiesDto,
  type IsolationLevelCapabilityDto,
  strongestAvailableIsolationLevel,
} from '@agenstra/containers-api';

import type { IsolationProbeResult } from '../types/isolation-probes.types';

import { computeIsolationCapabilityRevision, type IsolationHostFacts } from './isolation-revision.utils';

export function failedCapability(
  level: IsolationLevelCapabilityDto,
  reasonCode: string,
  reason: string,
): IsolationLevelCapabilityDto {
  return { rank: level.rank, runtime: level.runtime, state: 'probe-failed', reasonCode, reason };
}

/** State of a level after its check. */
export function capabilityAfterProbe(
  level: IsolationLevelCapabilityDto,
  result: IsolationProbeResult,
  fallbackReason: string,
): IsolationLevelCapabilityDto {
  if (result.ok) {
    return { rank: level.rank, runtime: level.runtime, state: 'ready' };
  }

  const failure = result as Extract<IsolationProbeResult, { ok: false }>;

  return failedCapability(level, failure.reasonCode ?? fallbackReason, failure.reason);
}

/** Without the standard level, the host cannot run environments at all. */
export function buildHostCapabilities(
  levels: HostIsolationCapabilitiesDto['levels'],
  probedAt: Date | null,
  facts: IsolationHostFacts,
): HostIsolationCapabilitiesDto {
  return {
    revision: computeIsolationCapabilityRevision({ ...facts, levels }),
    probedAt: probedAt ? probedAt.toISOString() : null,
    probing: false,
    levels,
    recommendedLevel: strongestAvailableIsolationLevel(levels),
    availableLevels: levels.standard.state === 'ready' ? availableIsolationLevels(levels) : [],
  };
}
