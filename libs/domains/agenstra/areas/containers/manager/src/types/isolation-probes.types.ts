import type { GvisorLevelRuntimes, IsolationReasonCode, IsolationRuntimes } from '@agenstra/containers-api';

/** What Docker says about the host. */
export interface DockerHostInfo {
  serverVersion: string | null;
  kernelVersion: string | null;
  defaultRuntime: string | null;
  /** Registered runtimes (name -> binary path / runtime type). */
  runtimes: Record<string, string | null>;
  /**
   * Arguments of registered runtimes as reported by Docker (name -> `runtimeArgs`, e.g.
   * `['--platform=kvm', '--network=host']`); `null` when Docker reports none. Runtimes registered as a
   * containerd shim (`runtimeType`, no `path`) are omitted: their options live in the shim configuration.
   */
  runtimeArgs: Record<string, string[] | null>;
}

export interface IsolationProbeOptions {
  /** Runtime requested for the probe container; omitted = Docker's default runtime. */
  runtime?: string;
  /** Runtime the probe container must report (defaults to `runtime`). */
  expectedRuntime?: string;
  image: string;
  timeoutMs: number;
  /** Also verify the egress guard topology (joining a namespace owned by a default-runtime container). */
  sharedNetworkNamespace?: boolean;
  /** Runtime used for the shared-namespace member (defaults to `runtime`). */
  sharedNetworkNamespaceRuntime?: string;
}

export type IsolationProbeResult =
  | { ok: true; gvisorKernelDetected?: boolean }
  | { ok: false; reasonCode: IsolationReasonCode; reason: string };

/** What the check of one gVisor level has to know. */
export interface GvisorLevelContext {
  runtimes: GvisorLevelRuntimes;
  hostInfo: DockerHostInfo;
  guarded: boolean;
  probeImageUnavailable: boolean;
  standardReady: boolean;
  image: string;
  timeoutMs: number;
  allRuntimes: IsolationRuntimes;
}
