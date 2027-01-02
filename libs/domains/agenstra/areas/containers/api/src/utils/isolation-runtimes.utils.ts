import {
  DEFAULT_ISOLATION_RUNTIMES,
  GVISOR_ISOLATION_LEVELS,
  ISOLATION_RUNTIME_VARIABLES,
  STANDARD_ISOLATION_RUNTIME,
} from '../constants/isolation.constants';
import type { IsolationLevel, IsolationRuntimes, StoredIsolation } from '../types/isolation.types';

import { effectiveIsolationLevel, isEnhancedIsolationLevel, isGvisorIsolationLevel } from './isolation-levels.utils';

/** Strict on purpose, so that a name can never smuggle options into requests to Docker. */
const RUNTIME_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

/** The names that the agent manager uses. What is no valid name counts as not set. */
export function resolveIsolationRuntimes(environment: Readonly<Record<string, string | undefined>>): IsolationRuntimes {
  const nameOr = (variable: string, fallback: string): string => {
    const configured = environment[variable]?.trim();

    return configured && RUNTIME_NAME.test(configured) ? configured : fallback;
  };

  return Object.fromEntries(
    GVISOR_ISOLATION_LEVELS.map((level) => [
      level,
      {
        runtime: nameOr(ISOLATION_RUNTIME_VARIABLES[level].runtime, DEFAULT_ISOLATION_RUNTIMES[level].runtime),
        sharedNetnsRuntime: nameOr(
          ISOLATION_RUNTIME_VARIABLES[level].sharedNetnsRuntime,
          DEFAULT_ISOLATION_RUNTIMES[level].sharedNetnsRuntime,
        ),
      },
    ]),
  ) as unknown as IsolationRuntimes;
}

/**
 * Docker runtime name backing an isolation level on this host (the Netstack variant for gVisor levels). MicroVM
 * launchers always run on runc: the VM is the boundary, and QEMU needs the host kernel's KVM (never gVisor).
 */
export function runtimeForIsolationLevel(
  level: IsolationLevel,
  runtimes: IsolationRuntimes = DEFAULT_ISOLATION_RUNTIMES,
): string {
  return isGvisorIsolationLevel(level) ? runtimes[level].runtime : STANDARD_ISOLATION_RUNTIME;
}

/**
 * Docker runtime a gVisor container must use on its network: workers sharing their egress guard's
 * namespace (`container:<id>`) or attached to a user-defined network need the kernel network stack
 * variant (`--network=host`) of their level, workers on the default bridge the Netstack variant.
 * Runtimes of no gVisor level (runc, unknown runtimes) are returned unchanged. Security relevant:
 * Netstack inside a guard namespace would take over its interfaces and bypass the guard's netfilter
 * rules and loopback proxy.
 */
export function mapGvisorRuntimeForNetwork(
  runtime: string,
  sharesNetworkNamespace: boolean,
  runtimes: IsolationRuntimes = DEFAULT_ISOLATION_RUNTIMES,
): string {
  for (const level of GVISOR_ISOLATION_LEVELS) {
    const own = runtimes[level];

    if (runtime === own.runtime || runtime === own.sharedNetnsRuntime) {
      return sharesNetworkNamespace ? own.sharedNetnsRuntime : own.runtime;
    }
  }

  return runtime;
}

/**
 * `updateContainer` options pinning the environment's runtime on every recreate path. gVisor
 * environments (sandboxed, sandboxed-kvm) always get their level's runtime explicitly (they never
 * silently come back on runc or another gVisor platform), microVM launchers always get runc (never a gVisor
 * daemon default); standard environments keep Docker's default runtime exactly as before isolation levels
 * existed (the current container's runtime is carried over).
 */
export function isolationRuntimeOptions(
  agent: StoredIsolation | null | undefined,
  runtimes: IsolationRuntimes = DEFAULT_ISOLATION_RUNTIMES,
): { runtime?: string } {
  if (!agent) {
    return {};
  }

  const level = effectiveIsolationLevel(agent.isolationLevel);

  return isEnhancedIsolationLevel(level) ? { runtime: runtimeForIsolationLevel(level, runtimes) } : {};
}

/** Expected-runtime argument list for `getEnvironmentApplyStrategy` (empty for standard environments). */
export function isolationRuntimeArgs(
  agent: StoredIsolation | null | undefined,
  runtimes: IsolationRuntimes = DEFAULT_ISOLATION_RUNTIMES,
): [] | [string] {
  const { runtime } = isolationRuntimeOptions(agent, runtimes);

  return runtime ? [runtime] : [];
}

/**
 * Docker runtime to request when creating a container of a level: the level's gVisor runtime for
 * `sandboxed` / `sandboxed-kvm`, runc for `microvm`; nothing (Docker's default runtime, normally runc) for
 * `standard`.
 */
export function containerRuntimeForIsolationLevel(
  level: IsolationLevel,
  runtimes: IsolationRuntimes = DEFAULT_ISOLATION_RUNTIMES,
): string | undefined {
  return isEnhancedIsolationLevel(level) ? runtimeForIsolationLevel(level, runtimes) : undefined;
}
