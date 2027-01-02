import { ContainerHostService } from './container-host.service';

const infoOf = (info: unknown): ReturnType<ContainerHostService['getDockerHostInfo']> =>
  new ContainerHostService({ info: async () => info } as never).getDockerHostInfo();

describe('ContainerHostService', () => {
  it('reports the runtimes with their arguments', async () => {
    await expect(
      infoOf({
        ServerVersion: '29.0.0',
        KernelVersion: '6.8.0',
        DefaultRuntime: 'runc',
        Runtimes: {
          runc: { path: 'runc' },
          runsc: { path: '/usr/local/bin/runsc', runtimeArgs: ['--platform=kvm', 1] },
          shim: { runtimeType: 'io.containerd.runsc.v1' },
          empty: null,
        },
      }),
    ).resolves.toEqual({
      serverVersion: '29.0.0',
      kernelVersion: '6.8.0',
      defaultRuntime: 'runc',
      runtimes: { runc: 'runc', runsc: '/usr/local/bin/runsc', shim: 'io.containerd.runsc.v1', empty: null },
      // Options of a shim are in its own configuration, so nothing is known about them.
      runtimeArgs: { runc: null, runsc: ['--platform=kvm'], empty: null },
    });
  });

  it('accepts a Docker that says nothing', async () => {
    await expect(infoOf({})).resolves.toEqual({
      serverVersion: null,
      kernelVersion: null,
      defaultRuntime: null,
      runtimes: {},
      runtimeArgs: {},
    });
  });
});
