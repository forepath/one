import {
  clearManagerEnvironment,
  createCapabilitiesService,
  createIsolationHost,
  hostInfo,
  type IsolationHost,
  kvmHostInfo,
  ok,
} from '../testing/isolation-hosts.testing';

import type { IsolationCapabilitiesService } from './isolation-capabilities.service';

describe('IsolationCapabilitiesService: gVisor on KVM', () => {
  const before = { ...process.env };
  let docker: jest.Mocked<IsolationHost>;
  let service: IsolationCapabilitiesService;

  beforeEach(() => {
    clearManagerEnvironment(process.env);
    docker = createIsolationHost();
    service = createCapabilitiesService(docker);
  });

  afterEach(async () => {
    await service.whenMicrovmProbed();
    service.onModuleDestroy();
    process.env = { ...before };
  });

  describe('sandboxed-kvm level', () => {
    it('is unsupported (not probed) when the KVM runtime is not registered', async () => {
      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual({
        rank: 3,
        runtime: 'runsc-kvm',
        state: 'unsupported',
        reasonCode: 'E_RUNTIME_NOT_REGISTERED',
        reason: "Docker runtime 'runsc-kvm' (gVisor KVM) is not registered on this host",
      });
      expect(result.recommendedLevel).toBe('sandboxed');
      expect(docker.runIsolationProbe).toHaveBeenCalledTimes(2);
    });

    it('is recommended when registered on the KVM platform and its probe passes', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual({ rank: 3, runtime: 'runsc-kvm', state: 'ready' });
      expect(result.recommendedLevel).toBe('sandboxed-kvm');
      expect(result.availableLevels).toEqual(['sandboxed-kvm', 'sandboxed', 'standard']);
      // The guard topology (shared namespace + agent network DNS) is verified with the KVM hostnet runtime.
      expect(docker.runIsolationProbe).toHaveBeenCalledWith(
        expect.objectContaining({
          runtime: 'runsc-kvm',
          sharedNetworkNamespace: true,
          sharedNetworkNamespaceRuntime: 'runsc-kvm-hostnet',
        }),
      );
      expect(docker.runIsolationProbe).toHaveBeenCalledTimes(3);
    });

    it('is probed independently of the sandboxed level', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());
      docker.runIsolationProbe.mockImplementation(async ({ runtime }) =>
        runtime === 'runsc-systrap' ? { ok: false, reasonCode: 'E_PROBE_EXEC_FAILED', reason: 'exec failed' } : ok,
      );

      const result = await service.probe();

      expect(result.levels.sandboxed.state).toBe('probe-failed');
      expect(result.levels['sandboxed-kvm'].state).toBe('ready');
      expect(result.recommendedLevel).toBe('sandboxed-kvm');
    });

    it('reports a host without /dev/kvm distinctly and keeps sandboxed', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());
      docker.runIsolationProbe.mockImplementation(async ({ runtime }) =>
        runtime === 'runsc-kvm'
          ? {
              ok: false,
              reasonCode: 'E_KVM_UNAVAILABLE',
              reason: 'The KVM device (/dev/kvm) is not available on this host',
            }
          : ok,
      );

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_KVM_UNAVAILABLE' }),
      );
      expect(result.recommendedLevel).toBe('sandboxed');
    });

    it('rejects runtimes registered with another gVisor platform', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-kvm': ['--platform=systrap'] }));

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_RUNTIME_MISCONFIGURED' }),
      );
      expect(docker.runIsolationProbe).not.toHaveBeenCalledWith(expect.objectContaining({ runtime: 'runsc-kvm' }));
    });

    it('rejects a guard runtime without the kernel network stack (security: Netstack bypasses the guard)', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-kvm-hostnet': ['--platform=kvm'] }));

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm'].reasonCode).toBe('E_RUNTIME_MISCONFIGURED');
      expect(result.levels['sandboxed-kvm'].reason).toContain('runsc-kvm-hostnet');
    });

    it('rejects a Netstack runtime registered with the host network', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-kvm': ['--platform=kvm', '--network=host'] }));

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm'].reasonCode).toBe('E_RUNTIME_MISCONFIGURED');
    });

    it('falls back to the name check when Docker reports no runtime arguments', async () => {
      // Older Docker releases report no runtime arguments for any runtime.
      docker.getDockerHostInfo.mockResolvedValue(
        kvmHostInfo({
          'runsc-systrap': null,
          'runsc-systrap-hostnet': null,
          'runsc-kvm': null,
          'runsc-kvm-hostnet': null,
        }),
      );

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm'].state).toBe('ready');
    });

    it('treats a KVM runtime registered without arguments as misconfigured when Docker reports arguments', async () => {
      // Docker omits runtimeArgs for runtimes registered without arguments (gVisor default platform: systrap).
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-kvm': null }));

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_RUNTIME_MISCONFIGURED' }),
      );
    });

    it('rejects a sandboxed guard runtime without the kernel network stack (security: guard bypass)', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-systrap-hostnet': ['--platform=systrap'] }));

      const result = await service.probe();

      expect(result.levels.sandboxed).toEqual(
        expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_RUNTIME_MISCONFIGURED' }),
      );
      expect(result.levels.sandboxed.reason).toContain('runsc-systrap-hostnet');
      expect(result.levels['sandboxed-kvm'].state).toBe('ready');
    });

    it('does not require the guard runtime network mode when no guard topology is used', async () => {
      Object.assign(process.env, { AGENT_EGRESS_GUARD_ENABLED: 'false' });
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-systrap-hostnet': ['--platform=systrap'] }));

      const result = await service.probe();

      expect(result.levels.sandboxed.state).toBe('ready');
    });

    it('rejects KVM runtime names that reuse another level runtime', async () => {
      Object.assign(process.env, { AGENT_SANDBOX_KVM_RUNTIME: 'runsc-systrap' });
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'probe-failed', reasonCode: 'E_RUNTIME_MISCONFIGURED' }),
      );
      expect(result.levels.sandboxed.state).toBe('ready');
    });

    it('checks runtimes registered as containerd shims by name only', async () => {
      const info = kvmHostInfo();

      // Shim runtimes (runtimeType, options in runsc.toml) are not part of runtimeArgs.
      delete info.runtimeArgs['runsc-kvm'];
      delete info.runtimeArgs['runsc-kvm-hostnet'];
      delete info.runtimeArgs['runsc-systrap-hostnet'];
      docker.getDockerHostInfo.mockResolvedValue(info);

      const result = await service.probe();

      expect(result.levels.sandboxed.state).toBe('ready');
      expect(result.levels['sandboxed-kvm'].state).toBe('ready');
    });

    it('keeps the name-based check of the sandboxed level (no new argument requirements)', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo({ 'runsc-systrap': ['--platform=ptrace'] }));

      const result = await service.probe();

      expect(result.levels.sandboxed.state).toBe('ready');
    });

    it('requires the KVM guard runtime when egress guards are enabled', async () => {
      const info = kvmHostInfo();

      delete info.runtimes['runsc-kvm-hostnet'];
      docker.getDockerHostInfo.mockResolvedValue(info);

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'unsupported', reasonCode: 'E_SHARED_NETNS_RUNTIME_NOT_REGISTERED' }),
      );
      expect(result.levels.sandboxed.state).toBe('ready');
    });

    it('uses configured runtime names', async () => {
      Object.assign(process.env, {
        AGENT_SANDBOX_KVM_RUNTIME: 'kvm-a',
        AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME: 'kvm-b',
      });
      docker.getDockerHostInfo.mockResolvedValue(
        hostInfo(
          {
            runc: 'runc',
            'runsc-systrap': '/usr/local/bin/runsc',
            'runsc-systrap-hostnet': '/usr/local/bin/runsc',
            'kvm-a': '/usr/local/bin/runsc',
            'kvm-b': '/usr/local/bin/runsc',
          },
          { 'kvm-a': ['--platform=kvm'], 'kvm-b': ['--platform=kvm', '--network=host'] },
        ),
      );

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(expect.objectContaining({ runtime: 'kvm-a', state: 'ready' }));
      expect(docker.runIsolationProbe).toHaveBeenCalledWith(
        expect.objectContaining({ runtime: 'kvm-a', sharedNetworkNamespaceRuntime: 'kvm-b' }),
      );
    });

    it('honours its own administrative switch', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());
      Object.assign(process.env, { AGENT_ISOLATION_SANDBOX_KVM_ENABLED: 'false' });

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ state: 'disabled-by-admin', reasonCode: 'E_DISABLED_BY_ADMIN' }),
      );
      expect(result.levels['sandboxed-kvm'].reason).toContain('AGENT_ISOLATION_SANDBOX_KVM_ENABLED=false');
      expect(result.levels.sandboxed.state).toBe('ready');
      expect(result.recommendedLevel).toBe('sandboxed');
    });

    it('is withheld when the standard floor or the probe image fails', async () => {
      docker.getDockerHostInfo.mockResolvedValue(kvmHostInfo());
      docker.runIsolationProbe.mockResolvedValue({ ok: false, reasonCode: 'E_PROBE_START_FAILED', reason: 'x' });

      const floorFailed = await service.probe();

      expect(floorFailed.levels['sandboxed-kvm'].reasonCode).toBe('E_RUNC_PROBE_FAILED');
      expect(floorFailed.recommendedLevel).toBeNull();

      docker.runIsolationProbe.mockResolvedValue({
        ok: false,
        reasonCode: 'E_PROBE_IMAGE_UNAVAILABLE',
        reason: 'pull',
      });

      const imageMissing = await service.probe();

      expect(imageMissing.levels['sandboxed-kvm'].reasonCode).toBe('E_PROBE_IMAGE_UNAVAILABLE');
      expect(imageMissing.recommendedLevel).toBe('standard');
    });

    it('reports Docker being unreachable for every level', async () => {
      docker.getDockerHostInfo.mockRejectedValue(new Error('connect ENOENT'));

      const result = await service.probe();

      expect(result.levels['sandboxed-kvm'].reasonCode).toBe('E_DOCKER_BASELINE_UNAVAILABLE');
    });

    it('counts runtime failures per level', async () => {
      await service.probe();
      docker.getDockerHostInfo.mockClear();

      service.recordRuntimeFailure('sandboxed-kvm');
      service.recordRuntimeFailure('sandboxed');
      service.recordRuntimeFailure('sandboxed-kvm');
      service.recordRuntimeFailure('sandboxed');
      expect(docker.getDockerHostInfo).not.toHaveBeenCalled();

      service.recordRuntimeSuccess('sandboxed');
      service.recordRuntimeFailure('sandboxed-kvm');
      await service.probe();
      expect(docker.getDockerHostInfo).toHaveBeenCalledTimes(1);
    });

    it('starts with the level pending', () => {
      expect(service.getCapabilities().levels['sandboxed-kvm']).toEqual(
        expect.objectContaining({ rank: 3, runtime: 'runsc-kvm', reasonCode: 'E_PROBE_PENDING' }),
      );
    });
  });
});
