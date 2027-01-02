import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';
import { hasRuntimeMismatch } from '../utils/container-runtime.utils';

describe('ContainerCreationService (isolation levels)', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockDocker: DockerDoubles['mockDocker'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockDocker } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('container isolation runtime', () => {
    let createdContainer: { id: string; start: jest.Mock; rename: jest.Mock; remove: jest.Mock; putArchive: jest.Mock };

    function inspectWithRuntime(runtime?: string) {
      return {
        Id: 'agent-id',
        Name: '/agent',
        Image: 'worker:latest',
        State: { Running: true },
        Config: { Image: 'worker:latest', Env: ['A=1'], ExposedPorts: {}, Labels: {} },
        HostConfig: { NetworkMode: 'agent-net', ...(runtime ? { Runtime: runtime } : {}) },
        NetworkSettings: { Networks: {} },
        Mounts: [],
      };
    }

    beforeEach(() => {
      createdContainer = {
        id: 'created-id',
        start: jest.fn().mockResolvedValue(undefined),
        rename: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        putArchive: jest.fn().mockResolvedValue(undefined),
      };
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(createdContainer);
      jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
      mockContainer.stop.mockResolvedValue(undefined);
      mockContainer.remove.mockResolvedValue(undefined);
    });

    it('names and labels the worker container when requested', async () => {
      await service.createContainer({
        image: 'worker:latest',
        name: 'agenstra-worker-agent-1',
        labels: { 'io.agenstra.agent-id': 'agent-1', 'io.agenstra.worker': '1' },
      });

      expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'agenstra-worker-agent-1',
          Labels: { 'io.agenstra.agent-id': 'agent-1', 'io.agenstra.worker': '1' },
        }),
      );
    });

    it('renames containers only when needed and reports conflicts', async () => {
      const rename = jest.fn().mockResolvedValue(undefined);

      (mockContainer as any).rename = rename;
      mockContainer.inspect.mockResolvedValue({ Name: '/great_matsumoto' });
      await expect(service.renameContainerIfNeeded('c1', 'agenstra-worker-a')).resolves.toBe('renamed');
      expect(rename).toHaveBeenCalledWith({ name: 'agenstra-worker-a' });

      mockContainer.inspect.mockResolvedValue({ Name: '/agenstra-worker-a' });
      rename.mockClear();
      await expect(service.renameContainerIfNeeded('c1', 'agenstra-worker-a')).resolves.toBe('unchanged');
      expect(rename).not.toHaveBeenCalled();

      mockContainer.inspect.mockResolvedValue({ Name: '/other' });
      rename.mockRejectedValue({ statusCode: 409 });
      await expect(service.renameContainerIfNeeded('c1', 'agenstra-worker-a')).resolves.toBe('conflict');

      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });
      await expect(service.renameContainerIfNeeded('c1', 'agenstra-worker-a')).resolves.toBe('missing');
    });

    it('sets the runtime explicitly on create', async () => {
      await service.createContainer({ image: 'worker:latest', runtime: 'runsc-systrap' });

      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-systrap');
    });

    it('does not set a runtime when none is requested', async () => {
      await service.createContainer({ image: 'worker:latest' });

      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBeUndefined();
    });

    it('carries the current runtime over when recreating without an expected runtime', async () => {
      mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runsc-systrap'));

      await service.updateContainer('agent-id', { env: { B: '2' } });

      // User-defined network: Docker's embedded DNS needs the kernel network stack variant.
      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-systrap-hostnet');
    });

    it('forces the expected runtime when recreating (sandboxed never comes back on runc)', async () => {
      mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runc'));

      await service.updateContainer('agent-id', { env: { B: '2' }, runtime: 'runsc-systrap' });

      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-systrap-hostnet');
    });

    it('keeps Netstack only on the default bridge', async () => {
      mockContainer.inspect.mockResolvedValue({
        ...inspectWithRuntime('runc'),
        HostConfig: { NetworkMode: 'bridge', Runtime: 'runc' },
      });

      await service.updateContainer('agent-id', { env: { B: '2' }, runtime: 'runsc-systrap' });

      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-systrap');
    });

    it('uses the kernel network stack variant for sandboxed workers on the agent network', async () => {
      await service.createContainer({ image: 'worker:latest', runtime: 'runsc-systrap', network: 'agent-net' });

      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-systrap-hostnet');
    });

    it('keeps the expected runtime when joining the egress guard namespace', async () => {
      mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runsc-systrap'));

      await service.updateContainer('agent-id', {
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN'],
        runtime: 'runsc-systrap',
      });

      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      // Netstack would bypass the guard: guarded sandboxed workers use the namespace network stack.
      expect(args.HostConfig.Runtime).toBe('runsc-systrap-hostnet');
      expect(args.HostConfig.NetworkMode).toBe('container:guard-1');
    });

    it('reports the recreate strategy when the runtime must change', async () => {
      mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runc'));

      await expect(service.getEnvironmentApplyStrategy('agent-id', 'runsc-systrap')).resolves.toBe('recreate');

      mockContainer.inspect.mockResolvedValue({
        ...inspectWithRuntime('runsc-systrap-hostnet'),
        HostConfig: { NetworkMode: 'container:guard-1', Runtime: 'runsc-systrap-hostnet' },
      });

      // A guarded sandboxed container already runs on the guard-compatible variant: no mismatch.
      await expect(service.getEnvironmentApplyStrategy('agent-id', 'runsc-systrap')).resolves.toBe('recreate');
      expect(
        hasRuntimeMismatch({ HostConfig: { Runtime: 'runsc-systrap-hostnet' } } as never, 'runsc-systrap-hostnet'),
      ).toBe(false);
    });

    it('reports registered runtimes and versions', async () => {
      (mockDocker as any).info = jest.fn().mockResolvedValue({
        ServerVersion: '29.0.0',
        KernelVersion: '6.8.0',
        DefaultRuntime: 'runc',
        Runtimes: {
          runc: { path: 'runc' },
          'runsc-systrap': { path: '/usr/local/bin/runsc' },
          'runsc-kvm-hostnet': { path: '/usr/local/bin/runsc', runtimeArgs: ['--platform=kvm', '--network=host', 7] },
          'runsc-shim': { runtimeType: 'io.containerd.runsc.v1' },
        },
      });

      await expect(service.getDockerHostInfo()).resolves.toEqual({
        serverVersion: '29.0.0',
        kernelVersion: '6.8.0',
        defaultRuntime: 'runc',
        runtimes: {
          runc: 'runc',
          'runsc-systrap': '/usr/local/bin/runsc',
          'runsc-kvm-hostnet': '/usr/local/bin/runsc',
          'runsc-shim': 'io.containerd.runsc.v1',
        },
        runtimeArgs: { runc: null, 'runsc-systrap': null, 'runsc-kvm-hostnet': ['--platform=kvm', '--network=host'] },
      });
    });

    describe('sandboxed-kvm runtimes', () => {
      it('uses the KVM Netstack runtime only on the default bridge', async () => {
        await service.createContainer({ image: 'worker:latest', runtime: 'runsc-kvm' });

        expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-kvm');
      });

      it('uses the KVM kernel network stack variant on the agent network (embedded DNS)', async () => {
        await service.createContainer({ image: 'worker:latest', runtime: 'runsc-kvm', network: 'agent-net' });

        expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-kvm-hostnet');
      });

      it('uses the KVM kernel network stack variant inside the egress guard namespace (no guard bypass)', async () => {
        await service.createContainer({
          image: 'worker:latest',
          runtime: 'runsc-kvm',
          sharedNetworkContainerId: 'guard-1',
        });

        const args = (mockDocker as any).createContainer.mock.calls[0][0];

        expect(args.HostConfig.Runtime).toBe('runsc-kvm-hostnet');
        expect(args.HostConfig.NetworkMode).toBe('container:guard-1');
      });

      it('keeps the KVM level when joining the egress guard namespace on recreate', async () => {
        mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runsc-kvm-hostnet'));

        await service.updateContainer('agent-id', {
          sharedNetworkContainerId: 'guard-1',
          capDrop: ['NET_ADMIN'],
          runtime: 'runsc-kvm',
        });

        const args = (mockDocker as any).createContainer.mock.calls[0][0];

        expect(args.HostConfig.Runtime).toBe('runsc-kvm-hostnet');
        expect(args.HostConfig.NetworkMode).toBe('container:guard-1');
      });

      it('carries the KVM runtime over when recreating without an expected runtime', async () => {
        mockContainer.inspect.mockResolvedValue(inspectWithRuntime('runsc-kvm'));

        await service.updateContainer('agent-id', { env: { B: '2' } });

        expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.Runtime).toBe('runsc-kvm-hostnet');
      });

      it('recreates a container that runs on another gVisor platform than its level', async () => {
        mockContainer.inspect.mockResolvedValue({
          ...inspectWithRuntime('runsc-systrap'),
          HostConfig: { NetworkMode: 'bridge', Runtime: 'runsc-systrap' },
        });

        await expect(service.getEnvironmentApplyStrategy('agent-id', 'runsc-kvm')).resolves.toBe('recreate');

        expect(hasRuntimeMismatch({ HostConfig: { Runtime: 'runsc-kvm-hostnet' } } as never, 'runsc-kvm-hostnet')).toBe(
          false,
        );
      });
    });
  });
});
