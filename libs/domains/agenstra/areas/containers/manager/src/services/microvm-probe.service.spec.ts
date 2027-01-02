import { Readable } from 'stream';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import {
  containerDouble,
  createMicrovmDoubles,
  execDouble,
  MICROVM_LABELS,
  type MicrovmDoubles,
} from '../testing/microvm-doubles.testing';
import { buildSingleFileTar } from '../utils/flat-tar.utils';

describe('MicrovmProbeService', () => {
  let service: ContainerServices;
  let docker: MicrovmDoubles['docker'];
  let containers: MicrovmDoubles['containers'];
  let image: MicrovmDoubles['image'];

  beforeEach(async () => {
    const doubles = createMicrovmDoubles();

    ({ docker, containers, image } = doubles);
    service = await createContainerServices(doubles.docker);
    jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
  });

  describe('runMicrovmProbe', () => {
    const probe = { image: 'registry/worker-microvm:test', ownerImage: 'registry/worker:test', timeoutMs: 30_000 };

    it('reports images without the microVM bridge as unsupported without booting anything', async () => {
      image.labels = {};

      await expect(service.runMicrovmProbe(probe)).resolves.toEqual(
        expect.objectContaining({ ok: false, reasonCode: 'E_MICROVM_IMAGE_UNSUPPORTED' }),
      );
      // Only the /dev/kvm pre-check container ran.
      expect(docker.createContainer).toHaveBeenCalledTimes(1);
      expect(docker.createContainer.mock.calls[0][0].Cmd).toEqual(['test -c /dev/kvm']);
    });

    it('checks /dev/kvm with the probe image before pulling the microVM image', async () => {
      const ensure = jest.spyOn(service, 'ensureImageExists');

      docker.createContainer.mockImplementationOnce(async () => {
        throw new Error(
          'error gathering device information while adding custom device "/dev/kvm": no such file or directory',
        );
      });

      await expect(service.runMicrovmProbe(probe)).resolves.toEqual(
        expect.objectContaining({ ok: false, reasonCode: 'E_KVM_UNAVAILABLE' }),
      );
      expect(ensure).toHaveBeenCalledWith(probe.ownerImage);
      expect(ensure).not.toHaveBeenCalledWith(probe.image);
    });

    it('reports hosts without /dev/kvm distinctly and cleans up', async () => {
      docker.createContainer.mockImplementation(async (options: { name: string }) => {
        if (options.name.endsWith('-microvm')) {
          throw new Error(
            'error gathering device information while adding custom device "/dev/kvm": no such file or directory',
          );
        }

        const container = containerDouble(options.name);

        containers.set(options.name, container);

        return container;
      });

      await expect(service.runMicrovmProbe(probe)).resolves.toEqual(
        expect.objectContaining({ ok: false, reasonCode: 'E_KVM_UNAVAILABLE' }),
      );
      expect([...containers.values()].every((container) => container.remove.mock.calls.length > 0)).toBe(true);
    });

    it('reports a microVM that never booted with the launcher reason', async () => {
      docker.createContainer.mockImplementation(async (options: { name: string }) => {
        const container = containerDouble(options.name, options.name.endsWith('-microvm') ? MICROVM_LABELS : {});

        if (options.name.endsWith('-microvm')) {
          container.exec.mockImplementation(async () =>
            execDouble('vm-exec: the microVM did not become ready in time', 125),
          );
          container.logs.mockResolvedValue(
            Buffer.from('agenstra-microvm: E_KVM_UNAVAILABLE: /dev/kvm is not accessible\n'),
          );
        }

        containers.set(options.name, container);

        return container;
      });

      await expect(service.runMicrovmProbe(probe)).resolves.toEqual(
        expect.objectContaining({ ok: false, reasonCode: 'E_KVM_UNAVAILABLE' }),
      );
    });

    it('boots one probe microVM in the owner namespace and checks the worker contract inside the guest', async () => {
      docker.createContainer.mockImplementation(async (options: { name: string }) => {
        const microvm = options.name.endsWith('-microvm');
        const container = containerDouble(options.name, microvm ? MICROVM_LABELS : {});

        container.exec.mockImplementation(async (exec: { Cmd: string[]; User?: string }) => {
          const script = exec.Cmd[exec.Cmd.length - 1];

          if (script === 'exit 7') {
            return execDouble('', 7);
          }

          if (script === 'id -u') {
            return execDouble('65534\r\n');
          }

          if (script.includes('urllib.request')) {
            return execDouble('agenstra-netns-ok\n');
          }

          return execDouble('');
        });
        container.getArchive.mockImplementation(async () =>
          Readable.from([buildSingleFileTar('coherence.txt', Buffer.from('agenstra-coherent'))]),
        );
        containers.set(options.name, container);

        return container;
      });

      await expect(service.runMicrovmProbe(probe)).resolves.toEqual({ ok: true });

      const vmOptions = docker.createContainer.mock.calls.find(([options]) => options.name.endsWith('-microvm'))![0];
      const ownerName = docker.createContainer.mock.calls.find(([options]) => options.name.endsWith('-netns-owner'))![0]
        .name;
      const vm = containers.get(vmOptions.name)!;

      expect(vmOptions.HostConfig).toEqual(
        expect.objectContaining({
          NetworkMode: `container:${ownerName}`,
          Runtime: 'runc',
          CapDrop: ['ALL'],
          Devices: [expect.objectContaining({ PathOnHost: '/dev/kvm' })],
        }),
      );
      expect(vmOptions.Env).toEqual(expect.arrayContaining(['AGENSTRA_MICROVM_LOOPBACK_PORTS=18765']));
      // Every probe command runs inside the guest (vm-exec), including the non-root check.
      expect(
        vm.exec.mock.calls.every(([exec]: [{ Cmd: string[] }]) => exec.Cmd[0] === '/usr/lib/agenstra-microvm/vm-exec'),
      ).toBe(true);
      expect(vm.exec.mock.calls.some(([exec]: [{ Cmd: string[] }]) => exec.Cmd.includes('65534'))).toBe(true);
      expect(vm.getArchive).toHaveBeenCalledWith({ path: '/guest/probe/coherence.txt' });
      expect(vm.remove).toHaveBeenCalled();
      expect(containers.get(ownerName)!.remove).toHaveBeenCalled();
    });
  });
});
