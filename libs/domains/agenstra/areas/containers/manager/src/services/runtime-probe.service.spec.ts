import { PassThrough } from 'stream';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('RuntimeProbeService', () => {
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

  describe('runIsolationProbe', () => {
    let probeContainers: any[];
    let volume: { remove: jest.Mock };

    function execFor(script: string, user?: string) {
      let exitCode = 0;
      let output = '';

      if (script === 'exit 7') {
        exitCode = 7;
      } else if (script === 'id -u') {
        output = user ?? '0';
      } else if (script.startsWith('dmesg')) {
        output = '[   0.000000] Starting gVisor...';
      } else if (script.includes('urllib')) {
        output = 'agenstra-netns-ok';
      }

      return {
        start: jest.fn().mockImplementation(async () => {
          const stream = new PassThrough();

          setImmediate(() => {
            stream.end(output);
          });

          return stream;
        }),
        inspect: jest.fn().mockResolvedValue({ Running: false, ExitCode: exitCode }),
      };
    }

    function probeContainer(id: string, runtime: string) {
      return {
        id,
        start: jest.fn().mockResolvedValue(undefined),
        stop: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        inspect: jest.fn().mockResolvedValue({ State: { Running: true }, HostConfig: { Runtime: runtime } }),
        exec: jest
          .fn()
          .mockImplementation(async (opts: { Cmd: string[]; User?: string }) => execFor(opts.Cmd[2], opts.User)),
        logs: jest.fn().mockResolvedValue(Buffer.from('agenstra-probe-stdout\nagenstra-probe-stderr\n')),
      };
    }

    beforeEach(() => {
      probeContainers = [];
      volume = { remove: jest.fn().mockResolvedValue(undefined) };
      (mockDocker as any).createVolume = jest.fn().mockResolvedValue({});
      (mockDocker as any).getVolume = jest.fn().mockReturnValue(volume);
      (mockDocker as any).createContainer = jest.fn().mockImplementation(async (opts: any) => {
        const container = probeContainer(`probe-${probeContainers.length}`, opts.HostConfig.Runtime);

        probeContainers.push(container);

        return container;
      });
      mockDocker.getContainer.mockImplementation(
        (id: string) => probeContainers.find((c) => c.id === id) ?? mockContainer,
      );
    });

    it('passes and cleans up every probe container and volume', async () => {
      const previousNetwork = process.env.AGENT_DOCKER_NETWORK;

      process.env.AGENT_DOCKER_NETWORK = 'agent-net';

      const result = await service.runIsolationProbe({
        runtime: 'runsc-systrap',
        image: 'worker:latest',
        timeoutMs: 10_000,
        sharedNetworkNamespace: true,
        sharedNetworkNamespaceRuntime: 'runsc-systrap-hostnet',
      });

      if (previousNetwork === undefined) {
        delete process.env.AGENT_DOCKER_NETWORK;
      } else {
        process.env.AGENT_DOCKER_NETWORK = previousNetwork;
      }

      expect(result).toEqual({ ok: true, gvisorKernelDetected: true });
      expect(probeContainers).toHaveLength(4);

      const [main, owner, member, networkMember] = (mockDocker as any).createContainer.mock.calls.map(
        (call: any[]) => call[0],
      );

      // Name resolution through Docker's embedded DNS on the agent network.
      expect(owner.HostConfig.NetworkMode).toBe('agent-net');
      expect(networkMember.HostConfig).toEqual(
        expect.objectContaining({ NetworkMode: 'agent-net', Runtime: 'runsc-systrap-hostnet' }),
      );

      expect(main.HostConfig).toEqual(
        expect.objectContaining({ Runtime: 'runsc-systrap', CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'] }),
      );
      expect(main.Labels).toEqual({ 'io.agenstra.isolation-probe': '1' });
      expect(owner.HostConfig.Runtime).toBeUndefined();
      expect(member.HostConfig.NetworkMode).toBe('container:probe-1');
      expect(member.HostConfig.Runtime).toBe('runsc-systrap-hostnet');
      expect(owner.Cmd[0]).toContain('http.server 18765 --bind 127.0.0.1');

      for (const container of probeContainers) {
        expect(container.remove).toHaveBeenCalledWith({ force: true, v: true });
      }

      expect(volume.remove).toHaveBeenCalled();
    });

    it('fails when the sandboxed member cannot reach the guard loopback proxy', async () => {
      (mockDocker as any).createContainer = jest.fn().mockImplementation(async (opts: any) => {
        const container = probeContainer(`probe-${probeContainers.length}`, opts.HostConfig.Runtime);

        if (opts.HostConfig.NetworkMode?.startsWith('container:')) {
          container.exec.mockImplementation(async () => ({
            start: jest.fn().mockImplementation(async () => {
              const stream = new PassThrough();

              setImmediate(() => stream.end('Connection refused'));

              return stream;
            }),
            inspect: jest.fn().mockResolvedValue({ Running: false, ExitCode: 1 }),
          }));
        }

        probeContainers.push(container);

        return container;
      });

      const result = await service.runIsolationProbe({
        runtime: 'runsc-systrap',
        image: 'worker:latest',
        timeoutMs: 10_000,
        sharedNetworkNamespace: true,
        sharedNetworkNamespaceRuntime: 'runsc-systrap-hostnet',
      });

      expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_SHARED_NETNS_FAILED' }));

      for (const container of probeContainers) {
        expect(container.remove).toHaveBeenCalled();
      }
    });

    it('removes containers created after a probe timeout', async () => {
      let releaseCreate: () => void = () => undefined;

      (mockDocker as any).createContainer = jest.fn().mockImplementation(async (opts: any) => {
        await new Promise<void>((resolve) => (releaseCreate = resolve));
        const container = probeContainer('late-probe', opts.HostConfig.Runtime);

        probeContainers.push(container);

        return container;
      });

      const result = await service.runIsolationProbe({
        runtime: 'runsc-systrap',
        image: 'worker:latest',
        timeoutMs: 20,
      });

      expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_PROBE_TIMEOUT' }));

      releaseCreate();

      // The late container is removed once the timed-out run settles (poll instead of a fixed delay).
      for (let attempt = 0; attempt < 100 && !probeContainers[0]?.remove.mock.calls.length; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      expect(probeContainers[0].remove).toHaveBeenCalledWith({ force: true, v: true });
    });

    it('fails with a runtime mismatch when Docker ran another runtime', async () => {
      (mockDocker as any).createContainer = jest.fn().mockImplementation(async () => {
        const container = probeContainer('probe-x', 'runc');

        probeContainers.push(container);

        return container;
      });

      const result = await service.runIsolationProbe({
        runtime: 'runsc-systrap',
        image: 'worker:latest',
        timeoutMs: 10_000,
      });

      expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_PROBE_RUNTIME_MISMATCH' }));
      expect(probeContainers[0].remove).toHaveBeenCalled();
    });

    it('fails when the container cannot start and still cleans up', async () => {
      (mockDocker as any).createContainer = jest.fn().mockImplementation(async () => {
        const container = probeContainer('probe-y', 'runsc-systrap');

        container.start.mockRejectedValue(new Error('unknown runtime'));
        probeContainers.push(container);

        return container;
      });

      const result = await service.runIsolationProbe({
        runtime: 'runsc-systrap',
        image: 'worker:latest',
        timeoutMs: 10_000,
      });

      expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_PROBE_START_FAILED' }));
      expect(probeContainers[0].remove).toHaveBeenCalled();
      expect(volume.remove).toHaveBeenCalled();
    });

    it('reports a host without /dev/kvm distinctly (KVM platform) and still cleans up', async () => {
      (mockDocker as any).createContainer = jest.fn().mockImplementation(async () => {
        const container = probeContainer('probe-k', 'runsc-kvm');

        container.start.mockRejectedValue(
          new Error(
            'OCI runtime create failed: creating container: cannot create sandbox: cannot create sandbox process: ' +
              'opening device file for platform "kvm": error opening KVM device file (/dev/kvm): no such file or directory',
          ),
        );
        probeContainers.push(container);

        return container;
      });

      const result = await service.runIsolationProbe({
        runtime: 'runsc-kvm',
        image: 'worker:latest',
        timeoutMs: 10_000,
      });

      expect(result).toEqual({
        ok: false,
        reasonCode: 'E_KVM_UNAVAILABLE',
        reason: 'The KVM device (/dev/kvm) is not available on this host',
      });
      expect(probeContainers[0].remove).toHaveBeenCalled();
      expect(volume.remove).toHaveBeenCalled();
    });

    it('reports an unavailable probe image without creating anything', async () => {
      jest.spyOn(service, 'ensureImageExists').mockRejectedValue(new Error('pull denied'));

      const result = await service.runIsolationProbe({ runtime: 'runc', image: 'worker:latest', timeoutMs: 10_000 });

      expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_PROBE_IMAGE_UNAVAILABLE' }));
      expect((mockDocker as any).createVolume).not.toHaveBeenCalled();
    });
  });
});
