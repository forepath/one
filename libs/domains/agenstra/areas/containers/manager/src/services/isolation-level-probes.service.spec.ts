import { DEFAULT_ISOLATION_RUNTIMES, type IsolationLevelCapabilityDto } from '@agenstra/containers-api';

import type { GvisorLevelContext } from '../types/isolation-probes.types';

import { IsolationLevelProbesService } from './isolation-level-probes.service';

const SETTINGS = { sandboxEnabled: true, sandboxKvmEnabled: true, microvmEnabled: true, microvmImage: 'vm:1' };
const LEVEL: IsolationLevelCapabilityDto = { rank: 2, runtime: 'runsc-systrap', state: 'unsupported' };
const contextWith = (more: Partial<GvisorLevelContext> = {}): GvisorLevelContext => ({
  runtimes: DEFAULT_ISOLATION_RUNTIMES.sandboxed,
  hostInfo: {
    serverVersion: null,
    kernelVersion: null,
    defaultRuntime: 'runc',
    runtimes: { 'runsc-systrap': 'runsc', 'runsc-systrap-hostnet': 'runsc' },
    runtimeArgs: {},
  },
  guarded: true,
  probeImageUnavailable: false,
  standardReady: true,
  image: 'probe:1',
  timeoutMs: 1,
  allRuntimes: DEFAULT_ISOLATION_RUNTIMES,
  ...more,
});

describe('IsolationLevelProbesService', () => {
  const runtimeProbe = { runIsolationProbe: jest.fn() };
  const microvmProbe = { runMicrovmProbe: jest.fn() };
  const create = (settings = {}): IsolationLevelProbesService =>
    new IsolationLevelProbesService(
      { ...SETTINGS, ...settings } as never,
      runtimeProbe as never,
      microvmProbe as never,
    );

  beforeEach(() => {
    runtimeProbe.runIsolationProbe.mockReset().mockResolvedValue({ ok: true });
    microvmProbe.runMicrovmProbe.mockReset().mockResolvedValue({ ok: true });
  });

  it('starts containers with the runtime of the level, and behind a guard with the other one', async () => {
    await expect(create().probeGvisorLevel('sandboxed', LEVEL, contextWith())).resolves.toMatchObject({
      state: 'ready',
    });
    expect(runtimeProbe.runIsolationProbe).toHaveBeenCalledWith({
      runtime: 'runsc-systrap',
      image: 'probe:1',
      timeoutMs: 1,
      sharedNetworkNamespace: true,
      sharedNetworkNamespaceRuntime: 'runsc-systrap-hostnet',
    });
  });

  it.each<[string, object, Partial<GvisorLevelContext>, string]>([
    ['switched off', { sandboxEnabled: false }, {}, 'E_DISABLED_BY_ADMIN'],
    ['missing runtime', {}, { hostInfo: { ...contextWith().hostInfo, runtimes: {} } }, 'E_RUNTIME_NOT_REGISTERED'],
    ['missing image', {}, { probeImageUnavailable: true }, 'E_PROBE_IMAGE_UNAVAILABLE'],
    ['standard level broken', {}, { standardReady: false }, 'E_RUNC_PROBE_FAILED'],
  ])('starts nothing with a cheap reason against the level: %s', async (_name, settings, context, reasonCode) => {
    await expect(create(settings).probeGvisorLevel('sandboxed', LEVEL, contextWith(context))).resolves.toMatchObject({
      reasonCode,
    });
    expect(runtimeProbe.runIsolationProbe).not.toHaveBeenCalled();
  });

  it('names the variable that switches a level off', async () => {
    const { reason } = await create({ sandboxKvmEnabled: false }).probeGvisorLevel(
      'sandboxed-kvm',
      LEVEL,
      contextWith(),
    );

    expect(reason).toContain('AGENT_ISOLATION_SANDBOX_KVM_ENABLED=false');
  });

  it('only starts a virtual machine when nothing speaks against it', () => {
    expect(create().microvmPrecheck(LEVEL, true)).toBeNull();
    expect(create().microvmPrecheck(LEVEL, false)).toMatchObject({ reasonCode: 'E_RUNC_PROBE_FAILED' });
    expect(create({ microvmEnabled: false }).microvmPrecheck(LEVEL, true)).toMatchObject({
      state: 'disabled-by-admin',
    });
  });

  it('separates hosts that cannot run virtual machines from a start that failed', async () => {
    const stateAfter = async (reasonCode: string): Promise<string> => {
      microvmProbe.runMicrovmProbe.mockResolvedValue({ ok: false, reasonCode, reason: 'no' });

      return (await create().probeMicrovmLevel(LEVEL, 'probe:1')).state;
    };

    expect(await stateAfter('E_KVM_UNAVAILABLE')).toBe('unsupported');
    expect(await stateAfter('E_MICROVM_IMAGE_UNSUPPORTED')).toBe('unsupported');
    expect(await stateAfter('E_MICROVM_BOOT_FAILED')).toBe('probe-failed');
  });
});
