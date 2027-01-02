import {
  ISOLATION_RUNTIME_VARIABLES,
  type IsolationRuntimes,
  resolveIsolationRuntimes,
} from '@agenstra/containers-api';

import type { AgentsSettings } from '../types/agents-settings.types';

/** The names of the gVisor runtimes on this host. */
export function isolationRuntimesOf(
  settings: Pick<
    AgentsSettings,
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
