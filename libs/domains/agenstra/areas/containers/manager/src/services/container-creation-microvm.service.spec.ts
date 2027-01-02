import { BadRequestException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createMicrovmDoubles, type MicrovmDoubles } from '../testing/microvm-doubles.testing';
import { parseEnvironmentFile } from '../utils/agent-environment-file.utils';
import { extractFirstFileFromTar } from '../utils/flat-tar.utils';

describe('ContainerCreationService (virtual machines)', () => {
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

  describe('createContainer', () => {
    it('creates a hardened runc launcher with /dev/kvm and mounts below the guest root', async () => {
      await service.createContainer({
        name: 'agenstra-worker-1',
        image: 'registry/worker-microvm:test',
        env: { OPENCODE_SERVER_PASSWORD: 'secret' },
        volumes: [
          { hostPath: '/opt/agents/1', containerPath: '/app' },
          { hostPath: '/opt/agents', containerPath: '/opt/workspace', readOnly: true },
        ],
        runtime: 'runc',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
        sharedNetworkContainerId: 'guard-1',
        microvm: true,
      });

      const options = docker.createContainer.mock.calls[0][0];

      expect(options.Env).toBeUndefined();
      expect(options.HostConfig).toEqual(
        expect.objectContaining({
          Runtime: 'runc',
          Init: false,
          NetworkMode: 'container:guard-1',
          Binds: ['/opt/agents/1:/guest/app', '/opt/agents:/guest/opt/workspace:ro'],
          Devices: [{ PathOnHost: '/dev/kvm', PathInContainer: '/dev/kvm', CgroupPermissions: 'rwm' }],
          CapDrop: ['ALL'],
          CapAdd: [
            'CHOWN',
            'DAC_OVERRIDE',
            'FOWNER',
            'FSETID',
            'SETUID',
            'SETGID',
            'MKNOD',
            'KILL',
            'SETPCAP',
            'SYS_CHROOT',
          ],
          SecurityOpt: ['no-new-privileges'],
        }),
      );
      expect(options.HostConfig.Mounts).toEqual([
        expect.objectContaining({ Type: 'volume', Target: '/guest/etc/agenstra/environment' }),
      ]);
      // Never network or system administration inside a namespace the launcher may share with the guard.
      expect(options.HostConfig.CapAdd).not.toEqual(expect.arrayContaining(['NET_ADMIN']));
      expect(options.HostConfig.CapAdd).not.toEqual(expect.arrayContaining(['NET_RAW']));
      expect(options.HostConfig.CapAdd).not.toEqual(expect.arrayContaining(['SYS_ADMIN']));

      const [archive, archiveOptions] = containers.get('agenstra-worker-1')!.putArchive.mock.calls[0];

      expect(archiveOptions).toEqual({ path: '/guest/etc/agenstra/environment' });
      expect(parseEnvironmentFile(extractFirstFileFromTar(archive))).toEqual({ OPENCODE_SERVER_PASSWORD: 'secret' });
    });

    it('refuses images that do not speak the microVM bridge protocol', async () => {
      image.labels = { 'io.agenstra.environment-mount': '1' };

      await expect(service.createContainer({ image: 'worker:latest', microvm: true })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.createContainer({ image: 'worker:latest', microvm: true })).rejects.toThrow(
        /E_MICROVM_IMAGE_UNSUPPORTED/,
      );
      expect(docker.createContainer).not.toHaveBeenCalled();
    });

    it('leaves other levels untouched', async () => {
      image.labels = {};
      await service.createContainer({ image: 'worker:latest', volumes: [{ hostPath: '/a', containerPath: '/app' }] });

      const options = docker.createContainer.mock.calls[0][0];

      expect(options.HostConfig.Binds).toEqual(['/a:/app']);
      expect(options.HostConfig.Devices).toBeUndefined();
      expect(options.HostConfig.CapAdd).toBeUndefined();
    });
  });
});
