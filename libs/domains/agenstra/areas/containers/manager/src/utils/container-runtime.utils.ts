import {
  type IsolationRuntimes,
  resolveIsolationRuntimes,
  ISOLATION_RUNTIME_VARIABLES,
} from '@agenstra/containers-api';
import type Docker = require('dockerode');

import type { ContainersSettings } from '../types/containers-settings.types';

/**
 * Whether a sandboxed container with this network mode needs gVisor's kernel network stack variant
 * (`--network=host`, i.e. the container namespace's stack instead of Netstack):
 * - `container:<id>` (egress guard namespace): Netstack would take over the guard's interfaces and
 *   bypass its netfilter rules and loopback proxy;
 * - user-defined networks: Docker's embedded DNS (127.0.0.11) relies on netfilter rules inside the
 *   container namespace, which Netstack bypasses (no name resolution at all).
 * Only the default bridge (resolv.conf points at the host's resolvers) works with Netstack.
 */
export function needsKernelNetworkStack(networkMode: string | null | undefined): boolean {
  const mode = (networkMode ?? '').trim();

  return mode !== '' && !['default', 'bridge', 'host', 'none'].includes(mode);
}

export function hasRuntimeMismatch(inspectInfo: Docker.ContainerInspectInfo, expected?: string): boolean {
  if (!expected) {
    return false;
  }

  const current = (inspectInfo.HostConfig as { Runtime?: string } | undefined)?.Runtime || 'runc';

  return current !== expected;
}

/** The names of the gVisor runtimes on this host. */
export function isolationRuntimesOf(
  settings: Pick<
    ContainersSettings,
    'sandboxRuntime' | 'sandboxSharedNetnsRuntime' | 'sandboxKvmRuntime' | 'sandboxKvmSharedNetnsRuntime'
  >,
): IsolationRuntimes {
  const { sandboxed, 'sandboxed-kvm': sandboxedKvm } = ISOLATION_RUNTIME_VARIABLES;

  return resolveIsolationRuntimes({
    [sandboxed.runtime]: settings.sandboxRuntime,
    [sandboxed.sharedNetnsRuntime]: settings.sandboxSharedNetnsRuntime,
    [sandboxedKvm.runtime]: settings.sandboxKvmRuntime,
    [sandboxedKvm.sharedNetnsRuntime]: settings.sandboxKvmSharedNetnsRuntime,
  });
}
