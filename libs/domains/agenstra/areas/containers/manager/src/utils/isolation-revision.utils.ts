import { createHash } from 'crypto';

import { ISOLATION_LEVELS, type IsolationLevel, type IsolationLevelCapabilityDto } from '@agenstra/containers-api';

/** What was found on the host. A change leads to a new revision, and open forms have to be checked again. */
export interface IsolationHostFacts {
  dockerVersion?: string | null;
  kernelVersion?: string | null;
  runtimes: Record<string, string | null | undefined>;
  probeImageId?: string | null;
  microvmImageId?: string | null;
}

/** Deterministic `sha256:` revision over the probed host state. */
export function computeIsolationCapabilityRevision(
  input: IsolationHostFacts & {
    levels: Record<IsolationLevel, Pick<IsolationLevelCapabilityDto, 'runtime' | 'state' | 'reasonCode'>>;
  },
): string {
  const canonical = JSON.stringify({
    microvmImageId: input.microvmImageId ?? null,
    dockerVersion: input.dockerVersion ?? null,
    kernelVersion: input.kernelVersion ?? null,
    runtimes: Object.keys(input.runtimes)
      .sort()
      .map((name) => [name, input.runtimes[name] ?? null]),
    probeImageId: input.probeImageId ?? null,
    levels: ISOLATION_LEVELS.map((level) => [
      level,
      input.levels[level].runtime,
      input.levels[level].state,
      input.levels[level].reasonCode ?? null,
    ]),
  });

  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`;
}
