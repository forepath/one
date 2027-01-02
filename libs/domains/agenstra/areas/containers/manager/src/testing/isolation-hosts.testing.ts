import { CONTAINERS_SETTINGS } from '../constants/containers.settings';
import type { ContainerHostService } from '../services/container-host.service';
import type { ContainerImagesService } from '../services/container-images.service';
import { IsolationCapabilitiesService } from '../services/isolation-capabilities.service';
import { IsolationLevelProbesService } from '../services/isolation-level-probes.service';
import type { MicrovmProbeService } from '../services/microvm-probe.service';
import type { ProbeContainersService } from '../services/probe-containers.service';
import type { RuntimeProbeService } from '../services/runtime-probe.service';
import type { DockerHostInfo, IsolationProbeResult } from '../types/isolation-probes.types';

export type IsolationHost = Pick<ContainerHostService, 'getDockerHostInfo'> &
  Pick<RuntimeProbeService, 'runIsolationProbe'> &
  Pick<MicrovmProbeService, 'runMicrovmProbe'> &
  Pick<ContainerImagesService, 'getImageId'> &
  Pick<ProbeContainersService, 'removeStaleIsolationProbes'>;

export function createCapabilitiesService(host: IsolationHost): IsolationCapabilitiesService {
  const all = host as never;
  const settings = CONTAINERS_SETTINGS.values;

  return new IsolationCapabilitiesService(
    settings,
    all,
    all,
    all,
    all,
    new IsolationLevelProbesService(settings, all, all),
  );
}

export const ok: IsolationProbeResult = { ok: true };
/** What most cloud VMs report: no hardware virtualization exposed to the host. */
export const noKvm: IsolationProbeResult = {
  ok: false,
  reasonCode: 'E_KVM_UNAVAILABLE',
  reason: 'The KVM device (/dev/kvm) is not available on this host',
};

export function hostInfo(
  runtimes: Record<string, string | null> = {
    runc: 'runc',
    'runsc-systrap': '/usr/local/bin/runsc',
    'runsc-systrap-hostnet': '/usr/local/bin/runsc',
  },
  runtimeArgs: Record<string, string[] | null> = {},
): DockerHostInfo {
  return { serverVersion: '29.0.0', kernelVersion: '6.8.0', defaultRuntime: 'runc', runtimes, runtimeArgs };
}

/** Host prepared with both gVisor platforms (runtime arguments as registered by the host script). */
export function kvmHostInfo(overrides: Record<string, string[] | null> = {}): DockerHostInfo {
  return hostInfo(
    {
      runc: 'runc',
      'runsc-systrap': '/usr/local/bin/runsc',
      'runsc-systrap-hostnet': '/usr/local/bin/runsc',
      'runsc-kvm': '/usr/local/bin/runsc',
      'runsc-kvm-hostnet': '/usr/local/bin/runsc',
    },
    {
      runc: null,
      'runsc-systrap': ['--platform=systrap'],
      'runsc-systrap-hostnet': ['--platform=systrap', '--network=host'],
      'runsc-kvm': ['--platform=kvm'],
      'runsc-kvm-hostnet': ['--platform=kvm', '--network=host'],
      ...overrides,
    },
  );
}

/** A host with gVisor and without hardware virtualization, where every check passes. */
export function createIsolationHost(): jest.Mocked<IsolationHost> {
  return {
    getDockerHostInfo: jest.fn().mockResolvedValue(hostInfo()),
    runIsolationProbe: jest.fn().mockResolvedValue(ok),
    runMicrovmProbe: jest.fn().mockResolvedValue(noKvm),
    getImageId: jest.fn().mockResolvedValue('sha256:image'),
    removeStaleIsolationProbes: jest.fn().mockResolvedValue(0),
  };
}

/** Takes the settings of the manager out of the environment, so that a test starts with the defaults. */
export function clearManagerEnvironment(env: NodeJS.ProcessEnv): void {
  for (const name of Object.keys(env)) {
    if (/^(AGENT_|OPENCODE_)/.test(name)) delete env[name];
  }
}
