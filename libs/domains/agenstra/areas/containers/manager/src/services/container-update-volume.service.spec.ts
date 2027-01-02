import { Readable } from 'stream';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';
import { parseEnvironmentFile, serializeEnvironmentFile } from '../utils/agent-environment-file.utils';
import { buildSingleFileTar, extractFirstFileFromTar } from '../utils/flat-tar.utils';

describe('ContainerUpdateService: environment volume', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockDocker: DockerDoubles['mockDocker'];
  let mockImage: DockerDoubles['mockImage'];
  let mockVolume: DockerDoubles['mockVolume'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockDocker, mockImage, mockVolume } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('updateContainer', () => {
    const containerId = 'test-container-id';
    const newContainerId = 'new-container-id';
    let newContainer: { id: string; start: jest.Mock; rename: jest.Mock; remove: jest.Mock; putArchive: jest.Mock };

    beforeEach(() => {
      newContainer = {
        id: newContainerId,
        start: jest.fn().mockResolvedValue(undefined),
        rename: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        putArchive: jest.fn().mockResolvedValue(undefined),
      };

      // Default mock setup: legacy container (no managed environment mount) with minimal config
      mockContainer.inspect.mockResolvedValue({
        Id: containerId,
        Name: '/test-container',
        Image: 'test-image:latest',
        State: { Running: true },
        Config: {
          Image: 'test-image:latest',
          Env: [],
          ExposedPorts: {},
          Labels: {},
        },
        HostConfig: {
          AutoRemove: false,
          RestartPolicy: { Name: 'unless-stopped' },
        },
        NetworkSettings: {
          Networks: {},
        },
        Mounts: [],
      });

      mockContainer.stop.mockResolvedValue(undefined);
      mockContainer.remove.mockResolvedValue(undefined);
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(newContainer);
      (mockDocker as any).createVolume = jest.fn().mockResolvedValue({});
      (mockDocker as any).getVolume = jest.fn().mockReturnValue(mockVolume);
      jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
    });

    describe('migration to the managed environment volume', () => {
      beforeEach(() => {
        mockImage.inspect.mockResolvedValue({
          Id: 'image-id',
          Config: {
            Labels: { 'io.agenstra.environment-mount': '1' },
            Env: ['PATH=/usr/bin', 'BROWSER=/usr/local/bin/chromium-agenstra'],
          },
        });
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          State: { Running: true },
          Config: {
            Image: 'test-image:latest',
            Env: ['PATH=/usr/bin', 'BROWSER=/usr/local/bin/chromium-agenstra', 'SECRET=old', 'OTHER=1'],
            Labels: {},
          },
          HostConfig: { AutoRemove: false },
          NetworkSettings: { Networks: {} },
          Mounts: [{ Type: 'bind', Source: '/opt/agents/a', Destination: '/app', RW: true }],
        });
      });

      it('should recreate once with the env moved into the managed env file', async () => {
        const result = await service.updateContainer(containerId, { env: { SECRET: 'new' } });

        expect(result).toBe(newContainerId);
        expect((mockDocker as any).createVolume).toHaveBeenCalledWith({
          Name: expect.stringMatching(/^agenstra-env-[0-9a-f-]{36}$/),
          Labels: { 'io.agenstra.environment-volume': 'true' },
        });

        const createArgs = (mockDocker as any).createContainer.mock.calls[0][0];
        const volumeName = (mockDocker as any).createVolume.mock.calls[0][0].Name;

        expect(createArgs.Env).toEqual(['PATH=/usr/bin', 'BROWSER=/usr/local/bin/chromium-agenstra']);
        expect(createArgs.Env.join('\n')).not.toContain('SECRET');
        expect(createArgs.HostConfig.Mounts).toEqual([
          { Type: 'volume', Source: volumeName, Target: '/etc/agenstra/environment', ReadOnly: false },
        ]);
        expect(createArgs.HostConfig.Binds).toEqual(['/opt/agents/a:/app', '/opt/agents:/opt/workspace:ro']);

        expect(newContainer.putArchive).toHaveBeenCalledTimes(1);
        const [archive, archiveOptions] = newContainer.putArchive.mock.calls[0];

        expect(archiveOptions).toEqual({ path: '/etc/agenstra/environment' });
        expect(parseEnvironmentFile(extractFirstFileFromTar(archive))).toEqual({ OTHER: '1', SECRET: 'new' });
        expect(newContainer.putArchive.mock.invocationCallOrder[0]).toBeLessThan(
          mockContainer.remove.mock.invocationCallOrder[0],
        );
      });

      it('should drop the new volume and keep the current container when seeding the env file fails', async () => {
        newContainer.putArchive.mockRejectedValue(new Error('putArchive failed'));

        await expect(service.updateContainer(containerId, { env: { SECRET: 'new' } })).rejects.toThrow(
          'putArchive failed',
        );
        expect(mockContainer.remove).not.toHaveBeenCalled();
        expect(newContainer.remove).toHaveBeenCalledWith({ force: true });
        expect(mockVolume.remove).toHaveBeenCalled();
      });
    });

    describe('managed environment volume (restart in place)', () => {
      const volumeName = 'agenstra-env-11111111-2222-3333-4444-555555555555';

      beforeEach(() => {
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          State: { Running: true },
          Config: {
            Image: 'test-image:latest',
            Env: ['PATH=/usr/bin'],
            Labels: { 'io.agenstra.environment-mount': '1' },
          },
          HostConfig: {},
          NetworkSettings: { Networks: {} },
          Mounts: [
            {
              Type: 'volume',
              Name: volumeName,
              Source: `/var/lib/docker/volumes/${volumeName}/_data`,
              Destination: '/etc/agenstra/environment',
              RW: true,
            },
          ],
        });
        mockContainer.getArchive.mockImplementation(async () =>
          Readable.from([
            buildSingleFileTar('environment', serializeEnvironmentFile({ KEEP: 'k', SECRET: 'old', DROP: 'x' })),
          ]),
        );
      });

      it('should report the restart strategy', async () => {
        await expect(service.getEnvironmentApplyStrategy(containerId)).resolves.toBe('restart');
      });

      it('should rewrite the env file and restart the same container without deleting it', async () => {
        const result = await service.updateContainer(containerId, {
          env: { SECRET: 'new value with "quotes"', DROP: undefined, ADDED: 'a\nb' },
        });

        expect(result).toBe(containerId);
        expect(mockContainer.restart).toHaveBeenCalled();
        expect(mockContainer.remove).not.toHaveBeenCalled();
        expect(mockContainer.stop).not.toHaveBeenCalled();
        expect((mockDocker as any).createContainer).not.toHaveBeenCalled();

        const [archive, archiveOptions] = mockContainer.putArchive.mock.calls[0];

        expect(archiveOptions).toEqual({ path: '/etc/agenstra/environment' });
        expect(parseEnvironmentFile(extractFirstFileFromTar(archive))).toEqual({
          ADDED: 'a\nb',
          KEEP: 'k',
          SECRET: 'new value with "quotes"',
        });
        expect(mockContainer.putArchive.mock.invocationCallOrder[0]).toBeLessThan(
          mockContainer.restart.mock.invocationCallOrder[0],
        );
      });

      it('should start a stopped container when restart reports a conflict', async () => {
        mockContainer.restart.mockRejectedValueOnce({ statusCode: 409 });

        await expect(service.updateContainer(containerId, { env: { SECRET: 'x' } })).resolves.toBe(containerId);
        expect(mockContainer.start).toHaveBeenCalled();
      });

      it('should not restart when writing the env file fails', async () => {
        mockContainer.putArchive.mockRejectedValue(new Error('disk full'));

        await expect(service.updateContainer(containerId, { env: { SECRET: 'x' } })).rejects.toThrow('disk full');
        expect(mockContainer.restart).not.toHaveBeenCalled();
      });

      it('should serialize concurrent updates of the same container', async () => {
        let stored = serializeEnvironmentFile({});

        mockContainer.getArchive.mockImplementation(async () =>
          Readable.from([buildSingleFileTar('environment', stored)]),
        );
        mockContainer.putArchive.mockImplementation(async (archive: Buffer) => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          stored = extractFirstFileFromTar(archive);
        });

        await Promise.all([
          service.updateContainer(containerId, { env: { A: '1' } }),
          service.updateContainer(containerId, { env: { B: '2' } }),
        ]);

        expect(parseEnvironmentFile(stored)).toEqual({ A: '1', B: '2' });
      });

      it('should expose the effective environment (Config.Env + env file)', async () => {
        await expect(service.getContainerEnvironmentMap(containerId)).resolves.toEqual({
          PATH: '/usr/bin',
          KEEP: 'k',
          SECRET: 'old',
          DROP: 'x',
        });
      });

      it('should pass the managed environment to docker exec via Env (never argv)', async () => {
        await service.getContainerHomeDirectory(containerId).catch(() => undefined);

        expect(mockContainer.exec).toHaveBeenCalledWith(
          expect.objectContaining({ Env: ['DROP=x', 'KEEP=k', 'SECRET=old'] }),
        );
        expect(JSON.stringify(mockContainer.exec.mock.calls[0][0].Cmd)).not.toContain('old');
      });

      it('should cache the managed environment for exec and refresh it after an update', async () => {
        await expect((service as any).getExecEnvironmentOptions(containerId, 'agenstra')).resolves.toEqual({
          Env: ['DROP=x', 'KEEP=k', 'SECRET=old'],
        });
        await (service as any).getExecEnvironmentOptions(containerId, 'agenstra');
        expect(mockContainer.getArchive).toHaveBeenCalledTimes(1);

        await service.updateContainer(containerId, { env: { SECRET: 'new' } });

        await expect((service as any).getExecEnvironmentOptions(containerId, 'agenstra')).resolves.toEqual({
          Env: ['DROP=x', 'KEEP=k', 'SECRET=new'],
        });
      });

      it('should reject oversized env files', async () => {
        const huge = Buffer.alloc(5 * 1024 * 1024, 0x41);

        mockContainer.getArchive.mockResolvedValue(Readable.from([huge]));

        await expect(service.updateContainer(containerId, { env: { A: '1' } })).rejects.toThrow('exceeds');
        expect(mockContainer.restart).not.toHaveBeenCalled();
      });
    });
  });
});
