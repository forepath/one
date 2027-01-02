import {
  GVISOR_ISOLATION_LEVELS,
  type HostIsolationApi,
  type HostIsolationCapabilitiesDto,
  isEnhancedIsolationLevel,
  ISOLATION_LEVEL_RANK,
  ISOLATION_LEVELS,
  type IsolationLevel,
  type IsolationLevelCapabilityDto,
  IsolationReasonCode,
  runtimeForIsolationLevel,
  STANDARD_ISOLATION_RUNTIME,
} from '@agenstra/containers-api';
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import type { ContainersSettings } from '../types/containers-settings.types';
import type { DockerHostInfo } from '../types/isolation-probes.types';
import { isolationRuntimesOf } from '../utils/container-runtime.utils';
import { buildHostCapabilities, capabilityAfterProbe, failedCapability } from '../utils/isolation-capability.utils';
import type { IsolationHostFacts } from '../utils/isolation-revision.utils';

import { ContainerHostService } from './container-host.service';
import { ContainerImagesService } from './container-images.service';
import { IsolationLevelProbesService } from './isolation-level-probes.service';
import { ProbeContainersService } from './probe-containers.service';
import { RuntimeProbeService } from './runtime-probe.service';

type CapabilityLevels = HostIsolationCapabilitiesDto['levels'];

/** So that the endpoint cannot keep the host busy with containers. */
const ON_DEMAND_MIN_AGE_MS = 30_000;

/**
 * Probes which container isolation levels this agent manager host can actually run.
 *
 * - Standard (`runc`) is the mandatory floor: when its probe fails the host is not runnable.
 * - Sandboxed (gVisor `runsc-systrap`) and sandboxed-kvm (gVisor `runsc-kvm`, KVM platform) each become
 *   `ready` only after their runtime is registered with Docker AND the complete probe (worker image
 *   contract, filesystem, exec, logs, shared egress namespace) passed on it. Presence of the binary or a
 *   daemon.json entry alone is never enough. The levels are probed independently on top of the floor.
 * - MicroVM becomes `ready` only after a probe microVM of the configured microVM image (matching bridge
 *   protocol) booted on `/dev/kvm` and passed the same contract inside the guest, joined to a runc-owned
 *   network namespace the way agents join their egress guard.
 *
 * Probes run on startup, periodically (with jitter), on demand, and after repeated runtime
 * failures. Concurrent probe requests share one in-flight probe.
 *
 * The microvm probe (image pull, VM boot) runs after the other levels were committed, in the background: creations
 * and API callers never wait for it. Until it completes, the level keeps its last known state (`E_PROBE_PENDING`
 * after a manager start); its result is committed as a new revision.
 */
@Injectable()
export class IsolationCapabilitiesService implements HostIsolationApi, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(IsolationCapabilitiesService.name);
  private capabilities: HostIsolationCapabilitiesDto;
  private inFlight?: Promise<HostIsolationCapabilitiesDto>;
  private microvmInFlight?: Promise<HostIsolationCapabilitiesDto>;
  private lastFacts: IsolationHostFacts = { runtimes: {} };
  private timer?: NodeJS.Timeout;
  private readonly consecutiveRuntimeFailures = new Map<Exclude<IsolationLevel, 'standard'>, number>();

  constructor(
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly host: ContainerHostService,
    private readonly images: ContainerImagesService,
    private readonly probeContainers: ProbeContainersService,
    private readonly runtimeProbe: RuntimeProbeService,
    private readonly levelProbes: IsolationLevelProbesService,
  ) {
    this.capabilities = this.buildInitialCapabilities();
  }

  onApplicationBootstrap(): void {
    void this.probeContainers
      .removeStaleIsolationProbes()
      .catch(() => 0)
      .then(() => this.probe())
      .catch((error: unknown) => this.logger.warn(`Initial isolation probe failed: ${(error as Error).message}`));

    if (this.settings.probeSchedulerEnabled) {
      this.scheduleNextProbe();
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  /** Current capability record (from the last completed probe). */
  getCapabilities(): HostIsolationCapabilitiesDto {
    return { ...this.capabilities, probing: this.inFlight !== undefined || this.microvmInFlight !== undefined };
  }

  /** Capabilities once a running background microvm probe completed (immediately when none is running). */
  async whenMicrovmProbed(): Promise<HostIsolationCapabilitiesDto> {
    await this.microvmInFlight?.catch(() => undefined);

    return this.getCapabilities();
  }

  /**
   * Capabilities to validate an environment creation against. Waits for the first probe after a
   * manager start, and re-probes when the standard floor is not ready (a transient failure such as
   * an unreachable registry must not keep the host unusable until the next scheduled probe).
   */
  async getCapabilitiesForCreation(): Promise<HostIsolationCapabilitiesDto> {
    if (this.capabilities.probedAt === null || this.capabilities.levels.standard.state !== 'ready') {
      return this.probe();
    }

    return this.getCapabilities();
  }

  /**
   * On-demand probe (API): joins a running probe and reuses results younger than
   * {@link ON_DEMAND_MIN_AGE_MS} so the endpoint cannot be used to
   * keep the host busy with probe containers.
   */
  async requestProbe(): Promise<HostIsolationCapabilitiesDto> {
    const probedAt = this.capabilities.probedAt ? Date.parse(this.capabilities.probedAt) : NaN;

    if (!this.inFlight && Number.isFinite(probedAt) && Date.now() - probedAt < ON_DEMAND_MIN_AGE_MS) {
      return this.getCapabilities();
    }

    return this.probe();
  }

  /** Run (or join) a full probe of every isolation level. */
  probe(): Promise<HostIsolationCapabilitiesDto> {
    if (!this.inFlight) {
      this.inFlight = this.runProbe().finally(() => {
        this.inFlight = undefined;
      });
    }

    return this.inFlight;
  }

  /** A gVisor / microVM environment container started fine: reset the failure streak of its level. */
  recordRuntimeSuccess(level: IsolationLevel): void {
    if (isEnhancedIsolationLevel(level)) {
      this.consecutiveRuntimeFailures.set(level, 0);
    }
  }

  /**
   * A gVisor / microVM environment container failed to be created/started. After the configured number of
   * consecutive failures of the same level the capabilities are re-probed, so a broken runtime stops
   * being offered. The failed workload is never re-run on another runtime.
   */
  recordRuntimeFailure(level: IsolationLevel): void {
    if (!isEnhancedIsolationLevel(level)) {
      return;
    }

    const failures = (this.consecutiveRuntimeFailures.get(level) ?? 0) + 1;

    if (failures >= this.settings.failureThreshold) {
      this.consecutiveRuntimeFailures.set(level, 0);
      this.logger.warn(`Repeated ${level} runtime failures: re-probing isolation capabilities`);
      void this.probe().catch(() => undefined);
    } else {
      this.consecutiveRuntimeFailures.set(level, failures);
    }
  }

  private scheduleNextProbe(): void {
    const base = this.settings.probeIntervalMs;
    // ±10% jitter avoids synchronized probes across many hosts.
    const delay = Math.round(base * (0.9 + Math.random() * 0.2));

    this.timer = setTimeout(() => {
      void this.probe()
        .catch(() => undefined)
        .finally(() => this.scheduleNextProbe());
    }, delay);
    this.timer.unref?.();
  }

  /** Without an image of its own, the check starts the one that the environments use. */
  private probeImage(): string {
    return this.settings.probeImage ?? this.settings.environmentImage ?? this.settings.defaultImage;
  }

  private buildInitialCapabilities(): HostIsolationCapabilitiesDto {
    const pending = (level: IsolationLevel): IsolationLevelCapabilityDto => ({
      rank: ISOLATION_LEVEL_RANK[level],
      runtime: runtimeForIsolationLevel(level, isolationRuntimesOf(this.settings)),
      state: 'probe-failed',
      reasonCode: IsolationReasonCode.PROBE_PENDING,
      reason: 'Isolation capabilities have not been probed yet',
    });
    const levels = Object.fromEntries(ISOLATION_LEVELS.map((level) => [level, pending(level)])) as CapabilityLevels;

    return buildHostCapabilities(levels, null, { runtimes: {} });
  }

  private async runProbe(): Promise<HostIsolationCapabilitiesDto> {
    // Workers behind an egress guard or on a user-defined agent network need the kernel network stack
    // variant of their gVisor level (Netstack bypasses the guard's netfilter rules and Docker's embedded DNS).
    const guarded = this.settings.egressGuardEnabled || !!this.settings.network;
    const image = this.probeImage();
    const timeoutMs = this.settings.probeTimeoutMs;
    const gvisorRuntimes = isolationRuntimesOf(this.settings);
    const levels = {
      standard: { rank: ISOLATION_LEVEL_RANK.standard, runtime: STANDARD_ISOLATION_RUNTIME, state: 'probe-failed' },
      ...Object.fromEntries(
        GVISOR_ISOLATION_LEVELS.map((level) => [
          level,
          { rank: ISOLATION_LEVEL_RANK[level], runtime: gvisorRuntimes[level].runtime, state: 'unsupported' },
        ]),
      ),
      microvm: { rank: ISOLATION_LEVEL_RANK.microvm, runtime: STANDARD_ISOLATION_RUNTIME, state: 'unsupported' },
    } as CapabilityLevels;
    let hostInfo: DockerHostInfo | null = null;

    try {
      hostInfo = await this.host.getDockerHostInfo();
    } catch (error) {
      this.logger.error(`Docker daemon unavailable for isolation probe: ${(error as Error).message}`);
      levels.standard = failedCapability(
        levels.standard,
        IsolationReasonCode.DOCKER_UNAVAILABLE,
        'Docker daemon is not reachable',
      );

      for (const level of ISOLATION_LEVELS.filter((candidate) => candidate !== 'standard')) {
        levels[level] = failedCapability(
          { ...levels[level], state: 'unsupported' },
          IsolationReasonCode.DOCKER_UNAVAILABLE,
          'Docker daemon is not reachable',
        );
      }

      return this.commit(levels, null, { runtimes: {} });
    }

    // Standard floor: Docker's default runtime (normally runc), exactly what environments used before
    // isolation levels existed.
    const standardRuntime = hostInfo.defaultRuntime || STANDARD_ISOLATION_RUNTIME;

    levels.standard = { ...levels.standard, runtime: standardRuntime };
    const standardResult = await this.runtimeProbe.runIsolationProbe({
      expectedRuntime: standardRuntime,
      image,
      timeoutMs,
    });

    levels.standard = capabilityAfterProbe(levels.standard, standardResult, IsolationReasonCode.RUNC_PROBE_FAILED);

    // An unavailable probe image (e.g. registry outage, custom AGENT_ISOLATION_PROBE_IMAGE) says nothing
    // about the Docker/runc baseline itself: keep the standard floor usable (as before isolation levels
    // existed) and only withhold the gVisor levels, which cannot be verified.
    const probeImageUnavailable =
      !standardResult.ok &&
      (standardResult as Extract<typeof standardResult, { ok: false }>).reasonCode ===
        IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE;

    if (probeImageUnavailable) {
      levels.standard = {
        ...levels.standard,
        state: 'ready',
        reasonCode: IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE,
        reason: 'The probe image is unavailable; the Docker baseline is reachable but could not be fully probed',
      };
    }

    // gVisor levels (optional, each only on top of a healthy floor, probed independently).
    for (const level of GVISOR_ISOLATION_LEVELS) {
      levels[level] = await this.levelProbes.probeGvisorLevel(level, levels[level], {
        runtimes: gvisorRuntimes[level],
        hostInfo,
        guarded,
        probeImageUnavailable,
        standardReady: levels.standard.state === 'ready',
        image,
        timeoutMs,
        allRuntimes: gvisorRuntimes,
      });
    }

    const microvmPrecheck = this.levelProbes.microvmPrecheck(levels.microvm, levels.standard.state === 'ready');
    const probeImageId = await this.images.getImageId(image).catch(() => null);
    const microvmImageId = await this.images.getImageId(this.settings.microvmImage).catch(() => null);

    this.lastFacts = {
      dockerVersion: hostInfo.serverVersion,
      kernelVersion: hostInfo.kernelVersion,
      runtimes: hostInfo.runtimes,
      probeImageId,
      microvmImageId,
    };

    // Read right before committing: a background microvm probe may have committed during the awaits above.
    const previousMicrovm = this.capabilities.levels.microvm;

    levels.microvm =
      microvmPrecheck ??
      (this.capabilities.probedAt !== null && previousMicrovm.reasonCode !== IsolationReasonCode.RUNC_PROBE_FAILED
        ? previousMicrovm
        : failedCapability(
            levels.microvm,
            IsolationReasonCode.PROBE_PENDING,
            'The microVM probe has not completed yet',
          ));
    this.commit(levels, new Date(), this.lastFacts);

    if (!microvmPrecheck && !this.microvmInFlight) {
      this.microvmInFlight = this.probeMicrovmInBackground(image).finally(() => {
        this.microvmInFlight = undefined;
      });
    }

    return this.getCapabilities();
  }

  /** Background microvm probe; commits its result on top of the latest committed record. */
  private async probeMicrovmInBackground(probeImage: string): Promise<HostIsolationCapabilitiesDto> {
    let level: IsolationLevelCapabilityDto;

    try {
      level = await this.levelProbes.probeMicrovmLevel(this.capabilities.levels.microvm, probeImage);
    } catch (error) {
      level = failedCapability(
        this.capabilities.levels.microvm,
        IsolationReasonCode.MICROVM_BOOT_FAILED,
        `MicroVM probe failed: ${(error as Error).message}`.slice(0, 300),
      );
    }

    const microvmImageId = await this.images.getImageId(this.settings.microvmImage).catch(() => null);

    this.lastFacts = { ...this.lastFacts, microvmImageId };

    // A floor that failed in the meantime wins (it was committed by a newer probe).
    if (this.capabilities.levels.standard.state !== 'ready') {
      return this.getCapabilities();
    }

    return this.commit(
      { ...this.capabilities.levels, microvm: level },
      this.capabilities.probedAt ? new Date(this.capabilities.probedAt) : new Date(),
      this.lastFacts,
    );
  }

  private commit(
    levels: CapabilityLevels,
    probedAt: Date | null,
    facts: IsolationHostFacts,
  ): HostIsolationCapabilitiesDto {
    const previous = this.capabilities;
    const next = buildHostCapabilities(levels, probedAt, facts);

    this.capabilities = next;

    if (previous.revision !== next.revision) {
      const states = ISOLATION_LEVELS.map(
        (level) =>
          `${level}=${next.levels[level].state}` +
          (level !== 'standard' && next.levels[level].reasonCode ? ` (${next.levels[level].reasonCode})` : ''),
      ).join(', ');

      this.logger.log(`Isolation capabilities: ${states}, recommended=${next.recommendedLevel ?? 'none'}`);
    }

    return { ...next, probing: false };
  }
}
