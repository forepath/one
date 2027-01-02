import {
  type GvisorIsolationLevel,
  type IsolationLevelCapabilityDto,
  IsolationReasonCode,
} from '@agenstra/containers-api';
import { Inject, Injectable } from '@nestjs/common';

import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import type { ContainersSettings } from '../types/containers-settings.types';
import type { GvisorLevelContext, IsolationProbeResult } from '../types/isolation-probes.types';
import { findMisconfiguredRuntime } from '../utils/gvisor-runtime-check.utils';
import { capabilityAfterProbe, failedCapability } from '../utils/isolation-capability.utils';

import { MicrovmProbeService } from './microvm-probe.service';
import { RuntimeProbeService } from './runtime-probe.service';

/** Name of the runtime of a level in the reasons. */
const GVISOR_LEVEL_LABEL: Readonly<Record<GvisorIsolationLevel, string>> = {
  sandboxed: 'gVisor',
  'sandboxed-kvm': 'gVisor KVM',
};
const GVISOR_LEVEL_SWITCH = { sandboxed: 'sandboxEnabled', 'sandboxed-kvm': 'sandboxKvmEnabled' } as const;
/** As administrators know them. */
const SWITCH_VARIABLES: Readonly<Record<GvisorIsolationLevel, string>> = {
  sandboxed: 'AGENT_ISOLATION_SANDBOX_ENABLED',
  'sandboxed-kvm': 'AGENT_ISOLATION_SANDBOX_KVM_ENABLED',
};

/** Checks the levels above the standard, each for itself. Cheap reasons against a level come first. */
@Injectable()
export class IsolationLevelProbesService {
  constructor(
    @Inject(CONTAINERS_SETTINGS.token) private readonly settings: ContainersSettings,
    private readonly runtimeProbe: RuntimeProbeService,
    private readonly microvmProbe: MicrovmProbeService,
  ) {}

  /** Probe chain of one gVisor level . */
  async probeGvisorLevel(
    level: GvisorIsolationLevel,
    capability: IsolationLevelCapabilityDto,
    context: GvisorLevelContext,
  ): Promise<IsolationLevelCapabilityDto> {
    const { runtimes, hostInfo, guarded } = context;
    const label = GVISOR_LEVEL_LABEL[level];

    if (!this.settings[GVISOR_LEVEL_SWITCH[level]]) {
      return {
        ...capability,
        state: 'disabled-by-admin',
        reasonCode: IsolationReasonCode.DISABLED_BY_ADMIN,
        reason: `The ${level} level is disabled on this agent manager (${SWITCH_VARIABLES[level]}=false)`,
      };
    }

    if (!(runtimes.runtime in hostInfo.runtimes)) {
      return {
        ...capability,
        state: 'unsupported',
        reasonCode: IsolationReasonCode.RUNTIME_NOT_REGISTERED,
        reason: `Docker runtime '${runtimes.runtime}' (${label}) is not registered on this host`,
      };
    }

    if (context.probeImageUnavailable) {
      return failedCapability(
        capability,
        IsolationReasonCode.PROBE_IMAGE_UNAVAILABLE,
        `The probe image is unavailable; the ${level} runtime cannot be verified`,
      );
    }

    if (
      guarded &&
      (runtimes.sharedNetnsRuntime === runtimes.runtime || !(runtimes.sharedNetnsRuntime in hostInfo.runtimes))
    ) {
      return {
        ...capability,
        state: 'unsupported',
        reasonCode: IsolationReasonCode.SHARED_NETNS_RUNTIME_NOT_REGISTERED,
        reason: `Docker runtime '${runtimes.sharedNetnsRuntime}' (${label} for workers behind an egress guard or on the agent network) is not registered on this host`,
      };
    }

    const misconfigured = findMisconfiguredRuntime(level, runtimes, hostInfo, guarded, context.allRuntimes);

    if (misconfigured) {
      return failedCapability(
        capability,
        IsolationReasonCode.RUNTIME_MISCONFIGURED,
        `Docker runtime '${misconfigured}' is not registered with the expected gVisor platform / network mode for the ${level} level`,
      );
    }

    if (!context.standardReady) {
      return failedCapability(
        capability,
        IsolationReasonCode.RUNC_PROBE_FAILED,
        'Skipped: the standard Docker baseline failed',
      );
    }

    const result = await this.runtimeProbe.runIsolationProbe({
      runtime: runtimes.runtime,
      image: context.image,
      timeoutMs: context.timeoutMs,
      sharedNetworkNamespace: guarded,
      sharedNetworkNamespaceRuntime: runtimes.sharedNetnsRuntime,
    });

    return capabilityAfterProbe(capability, result, IsolationReasonCode.PROBE_START_FAILED);
  }

  /** Cheap microvm states that need no probe microVM (`null`: a probe is needed). */
  microvmPrecheck(capability: IsolationLevelCapabilityDto, standardReady: boolean): IsolationLevelCapabilityDto | null {
    if (!this.settings.microvmEnabled) {
      return {
        ...capability,
        state: 'disabled-by-admin',
        reasonCode: IsolationReasonCode.DISABLED_BY_ADMIN,
        reason: 'The microvm level is disabled on this agent manager (AGENT_ISOLATION_MICROVM_ENABLED=false)',
      };
    }

    if (!standardReady) {
      return failedCapability(
        capability,
        IsolationReasonCode.RUNC_PROBE_FAILED,
        'Skipped: the standard Docker baseline failed',
      );
    }

    return null;
  }

  /**
   * Probe microVM of the configured microVM image (after a cheap `/dev/kvm` check; the protocol label is checked
   * before any VM boots). Hosts without `/dev/kvm` report `E_KVM_UNAVAILABLE`.
   */
  async probeMicrovmLevel(
    capability: IsolationLevelCapabilityDto,
    probeImage: string,
  ): Promise<IsolationLevelCapabilityDto> {
    const result = await this.microvmProbe.runMicrovmProbe({
      image: this.settings.microvmImage,
      ownerImage: probeImage,
      timeoutMs: this.settings.microvmProbeTimeoutMs,
    });

    if (!result.ok) {
      const failure = result as Extract<IsolationProbeResult, { ok: false }>;

      // Hosts without hardware virtualization or images without the bridge can never run the level.
      if (
        failure.reasonCode === IsolationReasonCode.KVM_UNAVAILABLE ||
        failure.reasonCode === IsolationReasonCode.MICROVM_IMAGE_UNSUPPORTED
      ) {
        return { ...capability, state: 'unsupported', reasonCode: failure.reasonCode, reason: failure.reason };
      }
    }

    return capabilityAfterProbe(capability, result, IsolationReasonCode.MICROVM_BOOT_FAILED);
  }
}
