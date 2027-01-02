import type { IsolationReasonCode } from '../constants/isolation.constants';

/**
 * Container isolation levels for agent (environment) workers.
 *
 * - `standard`: Docker's default OCI runtime (`runc`). Shares the host kernel; this is the setup every
 *   agent manager supported before isolation levels existed and the mandatory floor of every host.
 * - `sandboxed`: gVisor (`runsc`, systrap platform) registered as a dedicated Docker runtime. Workloads
 *   run on gVisor's userspace application kernel; only offered when the runtime passes the probe.
 * - `sandboxed-kvm`: gVisor on its KVM platform (`runsc --platform=kvm`). The application kernel runs
 *   in a hardware-virtualized address space and system calls trap into it through KVM instead of
 *   seccomp; needs `/dev/kvm` on the host and is only offered when its runtime passes the probe.
 * - `microvm`: the workload runs as a KVM microVM with its own guest kernel (libvirt/QEMU inside a hardened
 *   runc launcher container of the `agenstra-manager-worker-microvm` image); needs `/dev/kvm` on the host and
 *   is only offered when a probe microVM boots and passes the full worker contract.
 *
 * Levels are ranked; a higher rank means stronger isolation.
 */
export type IsolationLevel = 'standard' | 'sandboxed' | 'sandboxed-kvm' | 'microvm';

/** Isolation levels backed by gVisor. */
export type GvisorIsolationLevel = Exclude<IsolationLevel, 'standard' | 'microvm'>;

/** Runtime state of an isolation level on this host (derived from real probes, never from config alone). */
export type IsolationRuntimeState =
  | 'ready'
  | 'unsupported'
  | 'installation-failed'
  | 'probe-failed'
  | 'disabled-by-admin';

/** How the effective isolation level of an environment was chosen. */
export type IsolationSelectionSource = 'automatic' | 'user-confirmed' | 'user-override';

/**
 * State of one isolation level on an agent manager host.
 */
export interface IsolationLevelCapabilityDto {
  /** Strength rank (`1` = standard, `2` = sandboxed, `3` = sandboxed-kvm, `4` = microvm). */
  rank: number;
  /** Docker runtime name used for this level (`runc`, `runsc-systrap`, `runsc-kvm`). */
  runtime: string;
  state: IsolationRuntimeState;
  /** Stable machine-readable reason when the level is not `ready`. */
  reasonCode?: IsolationReasonCode | string;
  /** Short operator-facing explanation (never contains secrets or workspace content). */
  reason?: string;
}

/**
 * Isolation capability record of an agent manager host, derived from real runtime probes.
 */
export interface HostIsolationCapabilitiesDto {
  /** Content hash of the probed host state; changes whenever capabilities change. */
  revision: string;
  /** ISO timestamp of the last completed probe (`null` before the first probe finished). */
  probedAt: string | null;
  /** True while a probe is running (states reflect the previous probe). */
  probing: boolean;
  levels: Record<IsolationLevel, IsolationLevelCapabilityDto>;
  /** Strongest ready level, or `null` when the host cannot run environments at all. */
  recommendedLevel: IsolationLevel | null;
  /** Ready levels, strongest first. */
  availableLevels: IsolationLevel[];
}

/**
 * How the isolation level of an environment was selected (audit record).
 */
export interface AgentIsolationSelectionDto {
  /** Level that was automatically recommended when the environment was created. */
  automaticSelection?: IsolationLevel | null;
  /** Level the environment actually runs with. */
  effectiveSelection: IsolationLevel;
  selectionSource: IsolationSelectionSource;
  /** Controller user id that made the selection (when known). */
  selectedBy?: string | null;
  /** ISO timestamp of the selection. */
  selectedAt: string;
  /** Host capability revision the selection was validated against. */
  capabilityRevision?: string | null;
}

/**
 * Effective container isolation of an environment.
 */
export interface AgentIsolationDto {
  level: IsolationLevel;
  /** Docker runtime the environment's worker container runs on. */
  runtime: string;
  selection?: AgentIsolationSelectionDto | null;
}

/** Names of the two Docker runtimes of a gVisor level: with the network of gVisor and with the one of the kernel. */
export interface GvisorLevelRuntimes {
  runtime: string;
  /** For workers in the network of their guard or in a network of their own: `--network=host`. */
  sharedNetnsRuntime: string;
}

export type IsolationRuntimes = Readonly<Record<GvisorIsolationLevel, GvisorLevelRuntimes>>;

/** The stored level of an environment. Rows from before the levels have none. */
export interface StoredIsolation {
  isolationLevel?: string | null;
}

export type IsolationResolutionErrorCode =
  | 'invalid-level'
  | 'host-not-runnable'
  | 'level-unavailable'
  | 'stale-revision';

export interface IsolationResolution {
  level: IsolationLevel;
  automaticSelection: IsolationLevel;
  selectionSource: IsolationSelectionSource;
}
