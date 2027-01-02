import { Readable } from 'stream';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import {
  containerDouble,
  createMicrovmDoubles,
  MICROVM_LABELS,
  type MicrovmDoubles,
} from '../testing/microvm-doubles.testing';
import { parseEnvironmentFile, serializeEnvironmentFile } from '../utils/agent-environment-file.utils';
import { buildSingleFileTar, extractFirstFileFromTar } from '../utils/flat-tar.utils';

describe('ContainerUpdateService (virtual machines)', () => {
  let service: ContainerServices;
  let docker: MicrovmDoubles['docker'];
  let containers: MicrovmDoubles['containers'];

  beforeEach(async () => {
    const doubles = createMicrovmDoubles();

    ({ docker, containers } = doubles);
    service = await createContainerServices(doubles.docker);
    jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
  });

  describe('managed environment', () => {
    it('reads and rewrites the environment file below the guest root and restarts in place', async () => {
      const vm = containerDouble('vm-env', MICROVM_LABELS);

      vm.inspect.mockResolvedValue({
        Id: 'vm-env',
        Name: '/vm-env',
        State: { Running: true },
        Config: { Image: 'worker-microvm', Env: [], Labels: MICROVM_LABELS },
        HostConfig: { Runtime: 'runc' },
        NetworkSettings: { Networks: {} },
        Mounts: [{ Type: 'volume', Name: 'agenstra-env-1', Destination: '/guest/etc/agenstra/environment', RW: true }],
      });
      vm.getArchive.mockImplementation(async () =>
        Readable.from([buildSingleFileTar('environment', serializeEnvironmentFile({ KEEP: 'k' }))]),
      );
      containers.set('vm-env', vm);

      await expect(service.getEnvironmentApplyStrategy('vm-env', 'runc')).resolves.toBe('restart');
      await service.updateContainer('vm-env', { env: { ADDED: 'a' }, runtime: 'runc' });

      expect(vm.getArchive).toHaveBeenCalledWith({ path: '/guest/etc/agenstra/environment/environment' });
      expect(vm.putArchive.mock.calls[0][1]).toEqual({ path: '/guest/etc/agenstra/environment' });
      expect(parseEnvironmentFile(extractFirstFileFromTar(vm.putArchive.mock.calls[0][0]))).toEqual({
        KEEP: 'k',
        ADDED: 'a',
      });
      expect(vm.restart).toHaveBeenCalled();
      expect(docker.createContainer).not.toHaveBeenCalled();
    });

    it('keeps the launcher configuration and guest-root mounts when a microVM worker is recreated (guard join)', async () => {
      const vm = containerDouble('vm-re', MICROVM_LABELS);
      const hostConfig = {
        Runtime: 'runc',
        Devices: [{ PathOnHost: '/dev/kvm', PathInContainer: '/dev/kvm', CgroupPermissions: 'rwm' }],
        CapDrop: ['ALL'],
        CapAdd: ['CHOWN'],
        SecurityOpt: ['no-new-privileges'],
        Mounts: [{ Type: 'volume', Source: 'agenstra-env-2', Target: '/guest/etc/agenstra/environment' }],
      };

      vm.inspect.mockResolvedValue({
        Id: 'vm-re',
        Name: '/vm-re',
        State: { Running: true },
        Config: { Image: 'worker-microvm', Env: [], Labels: MICROVM_LABELS },
        HostConfig: hostConfig,
        NetworkSettings: { Networks: {} },
        Mounts: [
          { Type: 'volume', Name: 'agenstra-env-2', Destination: '/guest/etc/agenstra/environment', RW: true },
          { Type: 'bind', Source: '/opt/agents/1', Destination: '/guest/app', RW: true },
          { Type: 'bind', Source: '/opt/agents', Destination: '/guest/opt/workspace', RW: false },
        ],
      });
      containers.set('vm-re', vm);

      await service.updateContainer('vm-re', {
        sharedNetworkContainerId: 'guard-9',
        capDrop: ['NET_ADMIN'],
        runtime: 'runc',
      });

      const options = docker.createContainer.mock.calls[0][0];

      expect(options.HostConfig).toEqual(
        expect.objectContaining({
          Runtime: 'runc',
          NetworkMode: 'container:guard-9',
          Devices: hostConfig.Devices,
          CapAdd: ['CHOWN'],
          SecurityOpt: ['no-new-privileges'],
          Binds: ['/opt/agents/1:/guest/app', '/opt/agents:/guest/opt/workspace:ro'],
        }),
      );
      expect(options.HostConfig.CapDrop).toEqual(['ALL', 'NET_ADMIN']);
      expect(options.HostConfig.Mounts).toEqual([
        { Type: 'volume', Source: 'agenstra-env-2', Target: '/guest/etc/agenstra/environment', ReadOnly: false },
      ]);
    });
  });
});
