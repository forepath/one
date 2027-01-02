import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';
import { parseEnvironmentFile } from '../utils/agent-environment-file.utils';
import { extractFirstFileFromTar } from '../utils/flat-tar.utils';

describe('ContainerCreationService', () => {
  let service: ContainerServices;
  let mockDocker: DockerDoubles['mockDocker'];
  let mockImage: DockerDoubles['mockImage'];
  let mockVolume: DockerDoubles['mockVolume'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockDocker, mockImage, mockVolume } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('createContainer', () => {
    let createdContainer: { start: jest.Mock; id: string };

    beforeEach(() => {
      createdContainer = { start: jest.fn().mockResolvedValue(undefined), id: 'abc123' } as any;
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(createdContainer);
      jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
    });

    it('should create and start container with binds and ports', async () => {
      const result = await service.createContainer({
        image: 'node:22-alpine',
        env: { FOO: 'bar' },
        volumes: [
          { hostPath: '/host/a', containerPath: '/cnt/a' },
          { hostPath: '/host/b', containerPath: '/cnt/b', readOnly: true },
        ],
        ports: [
          { containerPort: 3000, hostPort: 3001 },
          { containerPort: 9229, protocol: 'tcp' },
        ],
        network: 'test-network',
      });

      expect(service.ensureImageExists).toHaveBeenCalledWith('node:22-alpine');
      expect((mockDocker as any).createContainer).toHaveBeenCalledWith({
        Image: 'node:22-alpine',
        Env: ['FOO=bar'],
        ExposedPorts: {
          '3000/tcp': {},
          '9229/tcp': {},
        },
        HostConfig: {
          Binds: ['/host/a:/cnt/a', '/host/b:/cnt/b:ro'],
          PortBindings: {
            '3000/tcp': [{ HostPort: '3001' }],
            '9229/tcp': [{ HostPort: undefined }],
          },
          AutoRemove: false,
          RestartPolicy: {
            Name: 'unless-stopped',
          },
          NetworkMode: 'test-network',
          SecurityOpt: ['no-new-privileges'],
          PidsLimit: 4096,
        },
      });
      expect(createdContainer.start).toHaveBeenCalled();
      expect(result).toBe('abc123');
    });

    it('should apply resource limits from the AGENT_CONTAINER_* environment', async () => {
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(createdContainer);
      jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
      process.env.AGENT_CONTAINER_PIDS_LIMIT = '512';
      process.env.AGENT_CONTAINER_MEMORY_BYTES = '2147483648';
      process.env.AGENT_CONTAINER_NANO_CPUS = '2000000000';

      try {
        await service.createContainer({ image: 'node:22-alpine' });
      } finally {
        delete process.env.AGENT_CONTAINER_PIDS_LIMIT;
        delete process.env.AGENT_CONTAINER_MEMORY_BYTES;
        delete process.env.AGENT_CONTAINER_NANO_CPUS;
      }

      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(args.HostConfig).toEqual(
        expect.objectContaining({
          SecurityOpt: ['no-new-privileges'],
          PidsLimit: 512,
          Memory: 2147483648,
          NanoCpus: 2000000000,
        }),
      );
    });

    it('should use env default image when image not provided', async () => {
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(createdContainer);
      const original = process.env.AGENT_DEFAULT_IMAGE;

      process.env.AGENT_DEFAULT_IMAGE = 'env/image:latest';

      try {
        const result = await service.createContainer({ volumes: [], ports: [] });

        expect(service.ensureImageExists).toHaveBeenCalledWith('env/image:latest');
        expect(result).toBe('abc123');
      } finally {
        process.env.AGENT_DEFAULT_IMAGE = original;
      }
    });

    it('should call ensureImageExists before creating container', async () => {
      const ensureSpy = jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);

      await service.createContainer({ image: 'node:22-alpine' });

      expect(ensureSpy).toHaveBeenCalledWith('node:22-alpine');
      ensureSpy.mockRestore();
    });

    it('should pass env values verbatim (no quoting or escaping) for images without the env-mount contract', async () => {
      await service.createContainer({
        image: 'node:22-alpine',
        env: { FOO: 'hello world', QUOTED: 'he said "hi"', PATHS: 'C:\\tools\nline2\rline3\tend' },
      });

      expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
        expect.objectContaining({
          Env: ['FOO=hello world', 'QUOTED=he said "hi"', 'PATHS=C:\\tools\nline2\rline3\tend'],
        }),
      );
    });

    it('should keep env out of Config.Env and seed the managed env file for images with the env-mount contract', async () => {
      (createdContainer as any).putArchive = jest.fn().mockResolvedValue(undefined);
      (mockDocker as any).createVolume = jest.fn().mockResolvedValue({});
      mockImage.inspect.mockResolvedValue({
        Id: 'image-id',
        Config: { Labels: { 'io.agenstra.environment-mount': '1' } },
      });

      const result = await service.createContainer({
        image: 'worker:latest',
        env: { OPENCODE_SERVER_PASSWORD: 'secret', EMPTY: undefined },
        volumes: [{ hostPath: '/host/a', containerPath: '/app' }],
      });
      const volumeName = (mockDocker as any).createVolume.mock.calls[0][0].Name;
      const createArgs = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(result).toBe('abc123');
      expect(volumeName).toMatch(/^agenstra-env-/);
      expect(createArgs.Env).toBeUndefined();
      expect(createArgs.HostConfig.Mounts).toEqual([
        { Type: 'volume', Source: volumeName, Target: '/etc/agenstra/environment', ReadOnly: false },
      ]);
      expect(createArgs.HostConfig.Binds).toEqual(['/host/a:/app']);

      const [archive, options] = (createdContainer as any).putArchive.mock.calls[0];

      expect(options).toEqual({ path: '/etc/agenstra/environment' });
      expect(parseEnvironmentFile(extractFirstFileFromTar(archive))).toEqual({
        EMPTY: '',
        OPENCODE_SERVER_PASSWORD: 'secret',
      });
      expect((createdContainer as any).putArchive.mock.invocationCallOrder[0]).toBeLessThan(
        createdContainer.start.mock.invocationCallOrder[0],
      );
    });

    it('should remove the env volume when container creation fails', async () => {
      (mockDocker as any).createVolume = jest.fn().mockResolvedValue({});
      (mockDocker as any).getVolume = jest.fn().mockReturnValue(mockVolume);
      (mockDocker as any).createContainer = jest.fn().mockRejectedValue(new Error('create failed'));
      mockImage.inspect.mockResolvedValue({
        Id: 'image-id',
        Config: { Labels: { 'io.agenstra.environment-mount': '1' } },
      });

      await expect(service.createContainer({ image: 'worker:latest', env: { A: '1' } })).rejects.toThrow(
        'create failed',
      );
      expect(mockVolume.remove).toHaveBeenCalled();
    });

    it('should set empty string when env value is undefined', async () => {
      await service.createContainer({ image: 'node:22-alpine', env: { EMPTY: undefined } });
      expect((mockDocker as any).createContainer).toHaveBeenCalledWith(expect.objectContaining({ Env: ['EMPTY='] }));
    });
  });
});
