import {
  type HostIsolationCapabilitiesDto,
  ISOLATION_LEVEL_RANK,
  ISOLATION_LEVELS,
  type IsolationLevel,
  type IsolationLevelCapabilityDto,
  runtimeForIsolationLevel,
} from '@agenstra/containers-api';
import type { WorkspaceIsolation } from '@agenstra/workspaces-api';

/** What an agent manager without isolation levels can do: only standard Docker, and nothing to choose. */
const ISOLATION_WITHOUT_LEVELS: WorkspaceIsolation = {
  supported: false,
  recommendedLevel: 'standard',
  availableLevels: ['standard'],
  levels: {
    standard: { rank: 1, runtime: 'runc', state: 'ready' },
    sandboxed: describeUnknownLevel('sandboxed'),
    'sandboxed-kvm': describeUnknownLevel('sandboxed-kvm'),
    microvm: describeUnknownLevel('microvm'),
  },
  revision: null,
  probedAt: null,
  probing: false,
  stale: false,
};

/** For a level that the agent manager is too old to know. */
function describeUnknownLevel(level: IsolationLevel): IsolationLevelCapabilityDto {
  return {
    rank: ISOLATION_LEVEL_RANK[level],
    runtime: runtimeForIsolationLevel(level),
    state: 'unsupported',
    reasonCode: 'E_MANAGER_UNSUPPORTED',
    reason:
      level === 'standard' || level === 'sandboxed'
        ? 'The agent manager of this workspace does not support container isolation levels yet'
        : `The agent manager of this workspace does not support the ${level} isolation level yet`,
  };
}

/** Adds the levels that the agent manager does not know, or did not know when the answer was stored. */
export function normalizeIsolationCapabilities(
  capabilities: HostIsolationCapabilitiesDto,
): HostIsolationCapabilitiesDto {
  const missing = ISOLATION_LEVELS.filter((level) => !capabilities.levels?.[level]);

  if (missing.length === 0) return capabilities;

  return {
    ...capabilities,
    levels: {
      ...capabilities.levels,
      ...Object.fromEntries(missing.map((level) => [level, describeUnknownLevel(level)])),
    } as HostIsolationCapabilitiesDto['levels'],
  };
}

export function summarizeIsolation(
  capabilities: HostIsolationCapabilitiesDto | undefined | null,
  stale = false,
): WorkspaceIsolation {
  if (!capabilities?.levels) return { ...ISOLATION_WITHOUT_LEVELS };

  return {
    supported: true,
    recommendedLevel: capabilities.recommendedLevel ?? null,
    availableLevels: capabilities.availableLevels ?? [],
    levels: normalizeIsolationCapabilities(capabilities).levels,
    revision: capabilities.revision ?? null,
    probedAt: capabilities.probedAt ?? null,
    probing: capabilities.probing === true,
    stale,
  };
}
