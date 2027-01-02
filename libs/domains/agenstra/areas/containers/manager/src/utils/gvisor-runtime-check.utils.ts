import {
  GVISOR_ISOLATION_LEVELS,
  type GvisorIsolationLevel,
  type GvisorLevelRuntimes,
  type IsolationRuntimes,
} from '@agenstra/containers-api';
import { parseGvisorRuntimeArgs } from '@forepath/shared/backend/util-container-runtime';

import type { DockerHostInfo } from '../types/isolation-probes.types';

/**
 * Name of a runtime of the level that contradicts the level, or `null`:
 * - the runtime used behind an egress guard / on the agent network must use the namespace's kernel
 *   network stack (`--network=host`) on every gVisor level (Netstack would bypass the guard);
 * - sandboxed-kvm runtimes must run on the KVM platform with the expected network mode and must not
 *   reuse a runtime name of another level (the network mapping would pick the other level's pair).
 * The Netstack runtime of the sandboxed level keeps its name-based check exactly as before. Docker
 * omits `runtimeArgs` for runtimes registered without arguments; only when Docker reports arguments
 * for no runtime at all (older releases) the check falls back to the runtime name.
 */
export function findMisconfiguredRuntime(
  level: GvisorIsolationLevel,
  runtimes: GvisorLevelRuntimes,
  hostInfo: DockerHostInfo,
  guarded: boolean,
  allRuntimes: IsolationRuntimes,
): string | null {
  const args = hostInfo.runtimeArgs ?? {};
  const argsReported = Object.values(args).some((value) => Array.isArray(value) && value.length > 0);
  const registeredAs = (name: string): { platform: string; hostNetwork: boolean } | null => {
    const reported = args[name];

    // Shim-registered runtimes (no entry) and Docker releases without runtime arguments: name only.
    if (!(name in args) || (!argsReported && !reported?.length)) {
      return null;
    }

    const parsed = parseGvisorRuntimeArgs(reported ?? []);

    // gVisor's default platform is systrap and its default network stack is Netstack.
    return { platform: parsed.platform ?? 'systrap', hostNetwork: parsed.network === 'host' };
  };

  if (guarded) {
    const sharedNetns = registeredAs(runtimes.sharedNetnsRuntime);

    if (sharedNetns && (!sharedNetns.hostNetwork || (level === 'sandboxed-kvm' && sharedNetns.platform !== 'kvm'))) {
      return runtimes.sharedNetnsRuntime;
    }
  }

  if (level !== 'sandboxed-kvm') {
    return null;
  }

  const otherNames = new Set(
    GVISOR_ISOLATION_LEVELS.filter((other) => other !== level).flatMap((other) => [
      allRuntimes[other].runtime,
      allRuntimes[other].sharedNetnsRuntime,
    ]),
  );

  for (const name of [runtimes.runtime, runtimes.sharedNetnsRuntime]) {
    if (otherNames.has(name)) {
      return name;
    }
  }

  const netstack = registeredAs(runtimes.runtime);

  if (netstack && (netstack.platform !== 'kvm' || netstack.hostNetwork)) {
    return runtimes.runtime;
  }

  return null;
}
