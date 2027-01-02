import type { GvisorIsolationLevel, IsolationLevel, IsolationRuntimes } from '../types/isolation.types';

export const ISOLATION_LEVELS: readonly IsolationLevel[] = [
  'standard',
  'sandboxed',
  'sandboxed-kvm',
  'microvm',
] as const;

export const ISOLATION_LEVEL_RANK: Readonly<Record<IsolationLevel, number>> = {
  standard: 1,
  sandboxed: 2,
  'sandboxed-kvm': 3,
  microvm: 4,
};

export const GVISOR_ISOLATION_LEVELS: readonly GvisorIsolationLevel[] = ['sandboxed', 'sandboxed-kvm'] as const;

/** Docker runtime of the standard level (Docker's built-in default). */
export const STANDARD_ISOLATION_RUNTIME = 'runc';

/**
 * Names under which the preparation of a host registers the runtimes of gVisor.
 *
 * Workers that join the network of their egress guard need `--network=host`: the network stack of gVisor (Netstack)
 * would take over the interfaces there and bypass the packet filter and the proxy of the guard.
 */
export const DEFAULT_ISOLATION_RUNTIMES: IsolationRuntimes = {
  sandboxed: { runtime: 'runsc-systrap', sharedNetnsRuntime: 'runsc-systrap-hostnet' },
  'sandboxed-kvm': { runtime: 'runsc-kvm', sharedNetnsRuntime: 'runsc-kvm-hostnet' },
};

/** Environment variables of the agent manager for other names. */
export const ISOLATION_RUNTIME_VARIABLES: IsolationRuntimes = {
  sandboxed: { runtime: 'AGENT_SANDBOX_RUNTIME', sharedNetnsRuntime: 'AGENT_SANDBOX_SHARED_NETNS_RUNTIME' },
  'sandboxed-kvm': {
    runtime: 'AGENT_SANDBOX_KVM_RUNTIME',
    sharedNetnsRuntime: 'AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME',
  },
};

/**
 * Machine-readable `code` of the `400` response when a gVisor or microVM environment container could not be
 * started (the environment was not created and is never retried on a weaker runtime).
 */
export const ISOLATION_RUNTIME_FAILURE_CODE = 'E_ISOLATION_RUNTIME_FAILED';

/** Default image of microVM workers (the worker image below `/guest` of a libvirt/QEMU launcher). */
export const MICROVM_IMAGE_DEFAULT = 'ghcr.io/forepath/agenstra-manager-worker-microvm:latest';

/** Operator-facing description of the microVM level (used in failure messages). */
export const MICROVM_ISOLATION_LEVEL_DESCRIPTION = 'microvm (KVM microVM)';

/** Operator-facing description of the runtime of a gVisor level (used in failure messages). */
export const GVISOR_ISOLATION_LEVEL_DESCRIPTION: Readonly<Record<GvisorIsolationLevel, string>> = {
  sandboxed: 'sandboxed (gVisor)',
  'sandboxed-kvm': 'sandboxed-kvm (gVisor on KVM)',
};

/** Stable reason codes reported alongside non-ready isolation states. */
export const IsolationReasonCode = {
  RUNTIME_NOT_REGISTERED: 'E_RUNTIME_NOT_REGISTERED',
  DOCKER_UNAVAILABLE: 'E_DOCKER_BASELINE_UNAVAILABLE',
  RUNC_PROBE_FAILED: 'E_RUNC_PROBE_FAILED',
  PROBE_PENDING: 'E_PROBE_PENDING',
  PROBE_IMAGE_UNAVAILABLE: 'E_PROBE_IMAGE_UNAVAILABLE',
  PROBE_START_FAILED: 'E_PROBE_START_FAILED',
  PROBE_EXEC_FAILED: 'E_PROBE_EXEC_FAILED',
  PROBE_FILESYSTEM_FAILED: 'E_PROBE_FILESYSTEM_FAILED',
  PROBE_LOGS_FAILED: 'E_PROBE_LOGS_FAILED',
  PROBE_RUNTIME_MISMATCH: 'E_PROBE_RUNTIME_MISMATCH',
  PROBE_TIMEOUT: 'E_PROBE_TIMEOUT',
  SHARED_NETNS_FAILED: 'E_SHARED_NETNS_FAILED',
  SHARED_NETNS_RUNTIME_NOT_REGISTERED: 'E_SHARED_NETNS_RUNTIME_NOT_REGISTERED',
  REPEATED_RUNTIME_FAILURES: 'E_REPEATED_RUNTIME_FAILURES',
  DISABLED_BY_ADMIN: 'E_DISABLED_BY_ADMIN',
  /** The KVM platform cannot open `/dev/kvm` (no hardware virtualization exposed to the host). */
  KVM_UNAVAILABLE: 'E_KVM_UNAVAILABLE',
  /** A runtime is registered under the expected name but with another gVisor platform / network mode. */
  RUNTIME_MISCONFIGURED: 'E_RUNTIME_MISCONFIGURED',
  /** The configured microVM image does not implement the microVM bridge protocol this manager speaks. */
  MICROVM_IMAGE_UNSUPPORTED: 'E_MICROVM_IMAGE_UNSUPPORTED',
  /** A probe microVM did not boot or its workload contract failed. */
  MICROVM_BOOT_FAILED: 'E_MICROVM_BOOT_FAILED',
} as const;

export type IsolationReasonCode = (typeof IsolationReasonCode)[keyof typeof IsolationReasonCode];
