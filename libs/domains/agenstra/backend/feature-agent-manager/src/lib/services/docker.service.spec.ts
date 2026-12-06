import { PassThrough, Readable } from 'stream';

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import Docker = require('dockerode');

import {
  buildSingleFileTar,
  extractFirstFileFromTar,
  parseEnvironmentFile,
  serializeEnvironmentFile,
} from '../utils/agent-environment-file.utils';

import { DockerService } from './docker.service';

// Mock dockerode
jest.mock('dockerode');

describe('DockerService', () => {
  let service: DockerService;
  let mockDocker: jest.Mocked<Docker>;
  let mockContainer: {
    inspect: jest.Mock;
    logs: jest.Mock;
    exec: jest.Mock;
    stop: jest.Mock;
    remove: jest.Mock;
    stats: jest.Mock;
    update: jest.Mock;
    restart: jest.Mock;
    start: jest.Mock;
    getArchive: jest.Mock;
    putArchive: jest.Mock;
    modem: {
      demuxStream: jest.Mock;
    };
  };
  let mockExec: {
    start: jest.Mock;
    inspect: jest.Mock;
  };
  let mockStream: NodeJS.ReadWriteStream;
  let mockNetwork: {
    inspect: jest.Mock;
    connect: jest.Mock;
    disconnect: jest.Mock;
    remove: jest.Mock;
    id: string;
  };
  let mockImage: {
    inspect: jest.Mock;
  };
  let mockVolume: { remove: jest.Mock };

  beforeEach(async () => {
    // Create mock stream
    mockStream = {
      write: jest.fn(),
      end: jest.fn(),
      on: jest.fn((event: string, callback: () => void) => {
        // Simulate stream end after a short delay for testing
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      }),
      once: jest.fn(),
      removeListener: jest.fn(),
      removeAllListeners: jest.fn(),
      setMaxListeners: jest.fn(),
      getMaxListeners: jest.fn(),
      listeners: jest.fn(),
      rawListeners: jest.fn(),
      emit: jest.fn(),
      listenerCount: jest.fn(),
      prependListener: jest.fn(),
      prependOnceListener: jest.fn(),
      eventNames: jest.fn(),
      pipe: jest.fn(),
      unpipe: jest.fn(),
      pause: jest.fn(),
      resume: jest.fn(),
      isPaused: jest.fn(),
      unshift: jest.fn(),
      read: jest.fn(),
      setEncoding: jest.fn(),
      destroy: jest.fn(),
      [Symbol.asyncIterator]: jest.fn(),
    } as any;

    // Create mock exec
    mockExec = {
      start: jest.fn().mockResolvedValue(mockStream),
      inspect: jest.fn().mockResolvedValue({ ExitCode: 0 }),
    };

    // Create mock container
    mockContainer = {
      inspect: jest.fn(),
      logs: jest.fn(),
      exec: jest.fn().mockResolvedValue(mockExec),
      stop: jest.fn(),
      remove: jest.fn(),
      stats: jest.fn(),
      update: jest.fn().mockResolvedValue(undefined),
      restart: jest.fn().mockResolvedValue(undefined),
      start: jest.fn().mockResolvedValue(undefined),
      getArchive: jest.fn().mockRejectedValue({ statusCode: 404 }),
      putArchive: jest.fn().mockResolvedValue(undefined),
      modem: {
        demuxStream: jest.fn(),
      },
    };
    mockVolume = { remove: jest.fn().mockResolvedValue(undefined) };

    // Create mock network
    mockNetwork = {
      inspect: jest.fn(),
      connect: jest.fn(),
      disconnect: jest.fn(),
      remove: jest.fn(),
      id: 'test-network-id',
    };

    mockImage = {
      inspect: jest.fn().mockResolvedValue({ Id: 'image-id' }),
    };

    // Create mock Docker instance
    mockDocker = {
      getContainer: jest.fn().mockReturnValue(mockContainer),
      getImage: jest.fn().mockReturnValue(mockImage),
      getNetwork: jest.fn().mockReturnValue(mockNetwork),
      createNetwork: jest.fn().mockResolvedValue(mockNetwork),
      pull: jest.fn().mockResolvedValue(undefined),
    } as any;

    // Mock Docker constructor
    (Docker as jest.MockedClass<typeof Docker>).mockImplementation(() => mockDocker);

    const module: TestingModule = await Test.createTestingModule({
      providers: [DockerService],
    }).compile();

    service = module.get<DockerService>(DockerService);
  });

  afterEach(() => {
    jest.clearAllMocks();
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

    describe('legacy container (recreate)', () => {
      it('should recreate container with updated env variables and return new container ID', async () => {
        const result = await service.updateContainer(containerId, {
          env: { FOO: 'bar', BAZ: 'qux' },
        });

        expect(service.ensureImageExists).toHaveBeenCalledWith('test-image:latest');
        expect(result).toBe(newContainerId);
        expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
        expect(mockContainer.inspect).toHaveBeenCalled();
        expect(mockContainer.stop).toHaveBeenCalled();
        expect(mockContainer.remove).toHaveBeenCalledWith({ force: true });
        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
          expect.objectContaining({
            Image: 'test-image:latest',
            Env: ['FOO=bar', 'BAZ=qux'],
          }),
        );
        expect(newContainer.rename).toHaveBeenCalledWith({ name: 'test-container' });
        expect(newContainer.start).toHaveBeenCalled();
        expect(newContainer.putArchive).not.toHaveBeenCalled();
      });

      it('should create the replacement before removing the current container', async () => {
        const order: string[] = [];

        (mockDocker as any).createContainer.mockImplementation(async () => {
          order.push('create');

          return newContainer;
        });
        mockContainer.remove.mockImplementation(async () => {
          order.push('remove');
        });
        newContainer.rename.mockImplementation(async () => {
          order.push('rename');
        });
        newContainer.start.mockImplementation(async () => {
          order.push('start');
        });

        await service.updateContainer(containerId, { env: { FOO: 'bar' } });

        expect(order).toEqual(['create', 'remove', 'rename', 'start']);
      });

      it('should throw NotFoundException when container does not exist', async () => {
        mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).rejects.toThrow(NotFoundException);
        expect(mockContainer.stop).not.toHaveBeenCalled();
        expect(mockContainer.remove).not.toHaveBeenCalled();
      });

      it('should tolerate the current container disappearing during removal', async () => {
        mockContainer.remove.mockRejectedValue({ statusCode: 404 });

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).resolves.toBe(newContainerId);
        expect(newContainer.start).toHaveBeenCalled();
      });

      it('should merge new env variables with existing ones', async () => {
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Image: 'test-image:latest',
          Config: {
            Image: 'test-image:latest',
            Env: ['EXISTING=value', 'OTHER=other'],
            ExposedPorts: {},
            Labels: {},
          },
          HostConfig: {
            AutoRemove: false,
          },
          NetworkSettings: {
            Networks: {},
          },
          Mounts: [],
        });

        await service.updateContainer(containerId, {
          env: { FOO: 'bar', EXISTING: 'newvalue' },
        });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
          expect.objectContaining({
            Env: ['EXISTING=newvalue', 'OTHER=other', 'FOO=bar'],
          }),
        );
      });

      it('should pass env values verbatim (no quoting or escaping)', async () => {
        await service.updateContainer(containerId, {
          env: { FOO: 'hello world', QUOTED: 'he said "hi"', PATHS: 'C:\\tools\nline2\rline3\tend' },
        });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
          expect.objectContaining({
            Env: ['FOO=hello world', 'QUOTED=he said "hi"', 'PATHS=C:\\tools\nline2\rline3\tend'],
          }),
        );
      });

      it('should not re-encode existing env values on subsequent updates', async () => {
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Config: { Image: 'test-image:latest', Env: ['LEGACY="a b"', 'PATHS=C:\\\\x'], Labels: {} },
          HostConfig: {},
          NetworkSettings: { Networks: {} },
          Mounts: [],
        });

        await service.updateContainer(containerId, { env: { FOO: 'bar' } });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
          expect.objectContaining({ Env: ['LEGACY="a b"', 'PATHS=C:\\\\x', 'FOO=bar'] }),
        );
      });

      it('should remove env variable when env value is undefined', async () => {
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Config: { Image: 'test-image:latest', Env: ['EMPTY=1', 'KEEP=1'], Labels: {} },
          HostConfig: {},
          NetworkSettings: { Networks: {} },
          Mounts: [],
        });

        await service.updateContainer(containerId, {
          env: { EMPTY: undefined },
        });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(expect.objectContaining({ Env: ['KEEP=1'] }));
      });

      it('should skip invalid variable names and values containing NUL', async () => {
        await service.updateContainer(containerId, {
          env: { '-i': 'x', 'A=B': 'x', NUL: 'a\0b', OK: '1' },
        });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(expect.objectContaining({ Env: ['OK=1'] }));
      });

      it('should handle empty or undefined env', async () => {
        await expect(service.updateContainer(containerId, { env: {} })).resolves.toBe(newContainerId);
        await expect(service.updateContainer(containerId, {})).resolves.toBe(newContainerId);
        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(expect.objectContaining({ Env: [] }));
      });

      it('should preserve container configuration when recreating', async () => {
        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Image: 'test-image:latest',
          Config: {
            Image: 'test-image:latest',
            Env: ['EXISTING=value'],
            ExposedPorts: { '8080/tcp': {} },
            Labels: { 'com.example.label': 'value' },
          },
          HostConfig: {
            AutoRemove: false,
            RestartPolicy: { Name: 'unless-stopped' },
          },
          NetworkSettings: {
            Networks: {},
          },
          Mounts: [
            {
              Type: 'bind',
              Source: '/host/path',
              Destination: '/container/path',
              RW: true,
            },
            {
              Type: 'volume',
              Name: 'named-volume',
              Source: '/var/lib/docker/volumes/named-volume/_data',
              Destination: '/data',
              RW: false,
            },
          ],
        });

        await service.updateContainer(containerId, {
          env: { FOO: 'bar' },
        });

        expect((mockDocker as any).createContainer).toHaveBeenCalledWith(
          expect.objectContaining({
            Image: 'test-image:latest',
            ExposedPorts: { '8080/tcp': {} },
            Labels: { 'com.example.label': 'value' },
            HostConfig: expect.objectContaining({
              Binds: ['/host/path:/container/path', 'named-volume:/data:ro', '/opt/agents:/opt/workspace:ro'],
              AutoRemove: false,
              RestartPolicy: { Name: 'unless-stopped' },
            }),
          }),
        );
        expect(newContainer.rename).toHaveBeenCalledWith({ name: 'test-container' });
      });

      it('should reconnect container to networks', async () => {
        const mockNetwork1 = {
          connect: jest.fn().mockResolvedValue(undefined),
        };
        const mockNetwork2 = {
          connect: jest.fn().mockResolvedValue(undefined),
        };

        mockDocker.getNetwork = jest.fn().mockReturnValueOnce(mockNetwork1).mockReturnValueOnce(mockNetwork2);

        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Image: 'test-image:latest',
          Config: {
            Image: 'test-image:latest',
            Env: [],
            ExposedPorts: {},
            Labels: {},
          },
          HostConfig: {
            AutoRemove: false,
          },
          NetworkSettings: {
            Networks: {
              network1: { NetworkID: 'net1' },
              network2: { NetworkID: 'net2' },
            },
          },
          Mounts: [],
        });

        await service.updateContainer(containerId, {
          env: { FOO: 'bar' },
        });

        expect(mockDocker.getNetwork).toHaveBeenCalledWith('network1');
        expect(mockDocker.getNetwork).toHaveBeenCalledWith('network2');
        expect(mockNetwork1.connect).toHaveBeenCalledWith({ Container: newContainerId });
        expect(mockNetwork2.connect).toHaveBeenCalledWith({ Container: newContainerId });
      });

      it('should handle network connection errors gracefully', async () => {
        const failingNetwork = {
          connect: jest.fn().mockRejectedValue(new Error('Network not found')),
        };

        mockDocker.getNetwork = jest.fn().mockReturnValue(failingNetwork);

        mockContainer.inspect.mockResolvedValue({
          Id: containerId,
          Name: '/test-container',
          Image: 'test-image:latest',
          Config: {
            Image: 'test-image:latest',
            Env: [],
            ExposedPorts: {},
            Labels: {},
          },
          HostConfig: {
            AutoRemove: false,
          },
          NetworkSettings: {
            Networks: {
              network1: { NetworkID: 'net1' },
            },
          },
          Mounts: [],
        });

        const result = await service.updateContainer(containerId, {
          env: { FOO: 'bar' },
        });

        expect(result).toBe(newContainerId);
        expect(newContainer.start).toHaveBeenCalled();
      });

      it('should handle stop errors gracefully if container is already stopped', async () => {
        mockContainer.stop.mockRejectedValue({ statusCode: 304 }); // Not Modified

        const result = await service.updateContainer(containerId, {
          env: { FOO: 'bar' },
        });

        expect(result).toBe(newContainerId);
        expect(mockContainer.remove).toHaveBeenCalled();
        expect((mockDocker as any).createContainer).toHaveBeenCalled();
      });

      it('should handle stop errors gracefully if container is not found', async () => {
        mockContainer.stop.mockRejectedValue({ statusCode: 404 });

        const result = await service.updateContainer(containerId, {
          env: { FOO: 'bar' },
        });

        expect(result).toBe(newContainerId);
        expect(mockContainer.remove).toHaveBeenCalled();
      });

      it('should propagate stop errors and discard the unused replacement', async () => {
        mockContainer.stop.mockRejectedValue(new Error('Stop failed'));

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).rejects.toThrow('Stop failed');
        expect(newContainer.remove).toHaveBeenCalledWith({ force: true });
        expect(mockContainer.remove).not.toHaveBeenCalled();
      });

      it('should restart the current container when its removal fails after stopping it', async () => {
        mockContainer.remove.mockRejectedValue(new Error('Remove failed'));

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).rejects.toThrow('Remove failed');
        expect(mockContainer.start).toHaveBeenCalled();
        expect(newContainer.remove).toHaveBeenCalledWith({ force: true });
      });

      it('should handle createContainer errors without touching the current container', async () => {
        (mockDocker as any).createContainer.mockRejectedValue(new Error('Create failed'));

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).rejects.toThrow('Create failed');
        expect(mockContainer.stop).not.toHaveBeenCalled();
        expect(mockContainer.remove).not.toHaveBeenCalled();
      });

      it('should handle start errors', async () => {
        newContainer.start.mockRejectedValue(new Error('Start failed'));

        await expect(service.updateContainer(containerId, { env: { FOO: 'bar' } })).rejects.toThrow('Start failed');
      });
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

    it('should report the recreate strategy for legacy containers', async () => {
      await expect(service.getEnvironmentApplyStrategy(containerId)).resolves.toBe('recreate');
    });
  });

  describe('execCommandStream', () => {
    it('should stream demuxed stdout and stderr chunks', async () => {
      const containerId = 'test-container-id';

      mockContainer.inspect.mockResolvedValue({ Id: containerId });

      const hijacked = new PassThrough() as unknown as NodeJS.ReadWriteStream;

      mockExec.start = jest.fn().mockResolvedValue(hijacked);
      mockContainer.exec = jest.fn().mockResolvedValue(mockExec);

      let capturedStdout: PassThrough | null = null;
      let capturedStderr: PassThrough | null = null;

      mockContainer.modem.demuxStream = jest.fn((_stream: unknown, stdout: PassThrough, stderr: PassThrough) => {
        capturedStdout = stdout;
        capturedStderr = stderr;
      });

      const received: Array<{ stream: 'stdout' | 'stderr'; chunk: string }> = [];
      const iter = service.execCommandStream(containerId, 'echo hello', 'input');
      const consume = (async () => {
        for await (const item of iter) {
          received.push(item);
        }
      })();

      // Wait until demuxStream captured streams
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(capturedStdout).not.toBeNull();
      expect(capturedStderr).not.toBeNull();

      capturedStdout?.write(Buffer.from('out-1'));
      capturedStderr?.write(Buffer.from('err-1'));
      capturedStdout?.end();
      capturedStderr?.end();

      await consume;

      expect(received).toEqual(
        expect.arrayContaining([
          { stream: 'stdout', chunk: 'out-1' },
          { stream: 'stderr', chunk: 'err-1' },
        ]),
      );
      expect(mockContainer.exec).toHaveBeenCalled();
      expect(mockContainer.modem.demuxStream).toHaveBeenCalled();
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      const iter = service.execCommandStream('missing', 'echo hello');

      await expect(
        (async () => {
          for await (const _item of iter) {
            // no-op
          }
        })(),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteContainer', () => {
    const containerId = 'test-container-id';

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.deleteContainer(containerId)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stop).not.toHaveBeenCalled();
      expect(mockContainer.remove).not.toHaveBeenCalled();
    });

    it('should stop and remove a running container', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: true },
      });
      mockContainer.stop.mockResolvedValue(undefined);
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stop).toHaveBeenCalled();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should remove the managed environment volume together with the container', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
        Mounts: [
          { Type: 'volume', Name: 'agenstra-env-abc', Destination: '/etc/agenstra/environment', RW: true },
          { Type: 'volume', Name: 'user-data', Destination: '/data', RW: true },
        ],
      });
      mockContainer.remove.mockResolvedValue(undefined);
      (mockDocker as any).getVolume = jest.fn().mockReturnValue(mockVolume);

      await service.deleteContainer(containerId);

      expect((mockDocker as any).getVolume).toHaveBeenCalledTimes(1);
      expect((mockDocker as any).getVolume).toHaveBeenCalledWith('agenstra-env-abc');
      expect(mockVolume.remove).toHaveBeenCalled();
    });

    it('should not fail deletion when removing the environment volume fails', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
        Mounts: [{ Type: 'volume', Name: 'agenstra-env-abc', Destination: '/etc/agenstra/environment', RW: true }],
      });
      mockContainer.remove.mockResolvedValue(undefined);
      mockVolume.remove.mockRejectedValue({ statusCode: 409, message: 'in use' });
      (mockDocker as any).getVolume = jest.fn().mockReturnValue(mockVolume);

      await expect(service.deleteContainer(containerId)).resolves.toBeUndefined();
    });

    it('should remove a stopped container without stopping', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
      });
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stop).not.toHaveBeenCalled();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should handle container with undefined state', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: undefined,
      });
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stop).not.toHaveBeenCalled();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should continue with removal if stop fails with non-409 error', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: true },
      });
      const stopError = new Error('Stop failed') as any;

      stopError.statusCode = 500;
      mockContainer.stop.mockRejectedValue(stopError);
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.stop).toHaveBeenCalled();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should ignore 409 error when stopping (container already stopped)', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: true },
      });
      const stopError = new Error('Container already stopped') as any;

      stopError.statusCode = 409;
      mockContainer.stop.mockRejectedValue(stopError);
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.stop).toHaveBeenCalled();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should handle container already removed (404 on remove)', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
      });
      const removeError = new Error('Container not found') as any;

      removeError.statusCode = 404;
      mockContainer.remove.mockRejectedValue(removeError);

      await expect(service.deleteContainer(containerId)).resolves.not.toThrow();
      expect(mockContainer.remove).toHaveBeenCalled();
    });

    it('should force remove container if still running (409 on remove)', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: true },
      });
      mockContainer.stop.mockResolvedValue(undefined);
      const removeError = new Error('Container is running') as any;

      removeError.statusCode = 409;
      mockContainer.remove.mockRejectedValueOnce(removeError).mockResolvedValueOnce(undefined);

      await service.deleteContainer(containerId);

      expect(mockContainer.remove).toHaveBeenCalledTimes(2);
      expect(mockContainer.remove).toHaveBeenNthCalledWith(1);
      expect(mockContainer.remove).toHaveBeenNthCalledWith(2, { force: true });
    });

    it('should throw error if force remove fails', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: true },
      });
      mockContainer.stop.mockResolvedValue(undefined);
      const removeError = new Error('Container is running') as any;

      removeError.statusCode = 409;
      const forceError = new Error('Force remove failed') as any;

      mockContainer.remove.mockRejectedValueOnce(removeError).mockRejectedValueOnce(forceError);

      await expect(service.deleteContainer(containerId)).rejects.toThrow('Force remove failed');
      expect(mockContainer.remove).toHaveBeenCalledTimes(2);
    });

    it('should throw error on other remove errors', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
      });
      const removeError = new Error('Remove failed') as any;

      removeError.statusCode = 500;
      mockContainer.remove.mockRejectedValue(removeError);

      await expect(service.deleteContainer(containerId)).rejects.toThrow('Remove failed');
    });

    it('should handle container inspection errors other than 404', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      await expect(service.deleteContainer(containerId)).rejects.toThrow('Docker daemon error');
      expect(mockContainer.stop).not.toHaveBeenCalled();
      expect(mockContainer.remove).not.toHaveBeenCalled();
    });

    it('should call getContainer with correct containerId', async () => {
      mockContainer.inspect.mockResolvedValue({
        State: { Running: false },
      });
      mockContainer.remove.mockResolvedValue(undefined);

      await service.deleteContainer(containerId);

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });
  });

  describe('ensureNetworkExists', () => {
    const networkName = 'agent-manager-network';

    it('returns when the network already exists', async () => {
      mockNetwork.inspect.mockResolvedValue({ Id: 'existing' });

      await service.ensureNetworkExists(networkName);

      expect(mockDocker.getNetwork).toHaveBeenCalledWith(networkName);
      expect((mockDocker as any).createNetwork).not.toHaveBeenCalled();
    });

    it('creates the network when inspect returns 404', async () => {
      mockNetwork.inspect.mockRejectedValue({ statusCode: 404 });

      await service.ensureNetworkExists(networkName);

      expect((mockDocker as any).createNetwork).toHaveBeenCalledWith({
        Name: networkName,
        Driver: 'bridge',
      });
    });

    it('treats create 409 as success', async () => {
      mockNetwork.inspect.mockRejectedValue({ statusCode: 404 });
      (mockDocker as any).createNetwork.mockRejectedValue({ statusCode: 409, message: 'already exists' });

      await expect(service.ensureNetworkExists(networkName)).resolves.toBeUndefined();
    });
  });

  describe('createNetwork', () => {
    const networkName = 'test-network';

    it('should create a network with default driver', async () => {
      const result = await service.createNetwork({ name: networkName });

      expect((mockDocker as any).createNetwork).toHaveBeenCalledWith({
        Name: networkName,
        Driver: 'bridge',
      });
      expect(result).toBe('test-network-id');
    });

    it('should create a network with custom driver', async () => {
      const result = await service.createNetwork({ name: networkName, driver: 'overlay' });

      expect((mockDocker as any).createNetwork).toHaveBeenCalledWith({
        Name: networkName,
        Driver: 'overlay',
      });
      expect(result).toBe('test-network-id');
    });

    it('should create a network and attach containers', async () => {
      const containerIds = ['container-1', 'container-2'];

      mockNetwork.connect.mockResolvedValue(undefined);

      const result = await service.createNetwork({ name: networkName, containerIds });

      expect((mockDocker as any).createNetwork).toHaveBeenCalledWith({
        Name: networkName,
        Driver: 'bridge',
      });
      expect(mockNetwork.connect).toHaveBeenCalledTimes(2);
      expect(mockNetwork.connect).toHaveBeenNthCalledWith(1, { Container: 'container-1' });
      expect(mockNetwork.connect).toHaveBeenNthCalledWith(2, { Container: 'container-2' });
      expect(result).toBe('test-network-id');
    });

    it('should continue attaching containers if one fails', async () => {
      const containerIds = ['container-1', 'container-2', 'container-3'];
      const connectError = new Error('Connection failed') as any;

      connectError.statusCode = 500;
      mockNetwork.connect
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(connectError)
        .mockResolvedValueOnce(undefined);

      const result = await service.createNetwork({ name: networkName, containerIds });

      expect(mockNetwork.connect).toHaveBeenCalledTimes(3);
      expect(result).toBe('test-network-id');
    });

    it('should create network without containers when containerIds is empty', async () => {
      const result = await service.createNetwork({ name: networkName, containerIds: [] });

      expect((mockDocker as any).createNetwork).toHaveBeenCalled();
      expect(mockNetwork.connect).not.toHaveBeenCalled();
      expect(result).toBe('test-network-id');
    });

    it('should create network without containers when containerIds is undefined', async () => {
      const result = await service.createNetwork({ name: networkName });

      expect((mockDocker as any).createNetwork).toHaveBeenCalled();
      expect(mockNetwork.connect).not.toHaveBeenCalled();
      expect(result).toBe('test-network-id');
    });

    it('should handle network creation errors', async () => {
      const createError = new Error('Network creation failed');

      (mockDocker as any).createNetwork.mockRejectedValue(createError);

      await expect(service.createNetwork({ name: networkName })).rejects.toThrow('Network creation failed');
    });
  });

  describe('deleteNetwork', () => {
    const networkId = 'test-network-id';

    it('should throw NotFoundException when network does not exist', async () => {
      mockNetwork.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.deleteNetwork(networkId)).rejects.toThrow(NotFoundException);
      expect(mockNetwork.inspect).toHaveBeenCalled();
      expect(mockNetwork.disconnect).not.toHaveBeenCalled();
      expect(mockNetwork.remove).not.toHaveBeenCalled();
    });

    it('should delete a network without containers', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {},
      });
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockNetwork.inspect).toHaveBeenCalled();
      expect(mockNetwork.disconnect).not.toHaveBeenCalled();
      expect(mockNetwork.remove).toHaveBeenCalled();
      expect(mockDocker.getNetwork).toHaveBeenCalledWith(networkId);
    });

    it('should disconnect containers before deleting network', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {
          'container-1': {
            Name: 'container-1',
            EndpointID: 'endpoint-1',
            MacAddress: '00:00:00:00:00:01',
            IPv4Address: '172.17.0.2/16',
            IPv6Address: '',
          },
          'container-2': {
            Name: 'container-2',
            EndpointID: 'endpoint-2',
            MacAddress: '00:00:00:00:00:02',
            IPv4Address: '172.17.0.3/16',
            IPv6Address: '',
          },
        },
      });
      mockNetwork.disconnect.mockResolvedValue(undefined);
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockNetwork.inspect).toHaveBeenCalled();
      expect(mockNetwork.disconnect).toHaveBeenCalledTimes(2);
      expect(mockNetwork.disconnect).toHaveBeenNthCalledWith(1, { Container: 'container-1' });
      expect(mockNetwork.disconnect).toHaveBeenNthCalledWith(2, { Container: 'container-2' });
      expect(mockNetwork.remove).toHaveBeenCalled();
    });

    it('should handle network with undefined Containers', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: undefined,
      });
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockNetwork.inspect).toHaveBeenCalled();
      expect(mockNetwork.disconnect).not.toHaveBeenCalled();
      expect(mockNetwork.remove).toHaveBeenCalled();
    });

    it('should continue disconnecting if one container disconnect fails', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {
          'container-1': {
            Name: 'container-1',
            EndpointID: 'endpoint-1',
            MacAddress: '00:00:00:00:00:01',
            IPv4Address: '172.17.0.2/16',
            IPv6Address: '',
          },
          'container-2': {
            Name: 'container-2',
            EndpointID: 'endpoint-2',
            MacAddress: '00:00:00:00:00:02',
            IPv4Address: '172.17.0.3/16',
            IPv6Address: '',
          },
        },
      });
      const disconnectError = new Error('Disconnect failed') as any;

      disconnectError.statusCode = 500;
      mockNetwork.disconnect.mockResolvedValueOnce(undefined).mockRejectedValueOnce(disconnectError);
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockNetwork.disconnect).toHaveBeenCalledTimes(2);
      expect(mockNetwork.remove).toHaveBeenCalled();
    });

    it('should ignore 404 errors when disconnecting containers', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {
          'container-1': {
            Name: 'container-1',
            EndpointID: 'endpoint-1',
            MacAddress: '00:00:00:00:00:01',
            IPv4Address: '172.17.0.2/16',
            IPv6Address: '',
          },
        },
      });
      const disconnectError = new Error('Container not found') as any;

      disconnectError.statusCode = 404;
      mockNetwork.disconnect.mockRejectedValue(disconnectError);
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockNetwork.disconnect).toHaveBeenCalled();
      expect(mockNetwork.remove).toHaveBeenCalled();
    });

    it('should handle network already removed (404 on remove)', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {},
      });
      const removeError = new Error('Network not found') as any;

      removeError.statusCode = 404;
      mockNetwork.remove.mockRejectedValue(removeError);

      await expect(service.deleteNetwork(networkId)).resolves.not.toThrow();
      expect(mockNetwork.remove).toHaveBeenCalled();
    });

    it('should throw error on other remove errors', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {},
      });
      const removeError = new Error('Remove failed') as any;

      removeError.statusCode = 500;
      mockNetwork.remove.mockRejectedValue(removeError);

      await expect(service.deleteNetwork(networkId)).rejects.toThrow('Remove failed');
    });

    it('should handle network inspection errors other than 404', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockNetwork.inspect.mockRejectedValue(error);

      await expect(service.deleteNetwork(networkId)).rejects.toThrow('Docker daemon error');
      expect(mockNetwork.disconnect).not.toHaveBeenCalled();
      expect(mockNetwork.remove).not.toHaveBeenCalled();
    });

    it('should call getNetwork with correct networkId', async () => {
      mockNetwork.inspect.mockResolvedValue({
        Containers: {},
      });
      mockNetwork.remove.mockResolvedValue(undefined);

      await service.deleteNetwork(networkId);

      expect(mockDocker.getNetwork).toHaveBeenCalledWith(networkId);
    });
  });

  describe('getContainerLogs', () => {
    const containerId = 'test-container-id';

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator to trigger the error
        }
      }).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should yield historical logs first', async () => {
      const historicalLogs = Buffer.from('line1\nline2\nline3\n');

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs
        .mockResolvedValueOnce(historicalLogs) // Historical logs
        .mockResolvedValueOnce(Buffer.from('')); // Live logs (empty buffer)

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['line1', 'line2', 'line3']);
      expect(mockContainer.logs).toHaveBeenCalledTimes(2);
      expect(mockContainer.logs).toHaveBeenNthCalledWith(1, {
        stdout: true,
        stderr: true,
        tail: 100,
        timestamps: false,
      });
    });

    it('should yield live logs after historical logs', async () => {
      const historicalLogs = Buffer.from('historical1\nhistorical2\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('live1\nlive2\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['historical1', 'historical2', 'live1', 'live2']);
      expect(mockContainer.logs).toHaveBeenNthCalledWith(2, {
        stdout: true,
        stderr: true,
        follow: true,
        tail: 0,
        timestamps: false,
      });
    });

    it('should handle live logs as a stream', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('live1\nlive2\n');
          yield Buffer.from('live3\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toContain('historical');
      expect(logs).toContain('live1');
      expect(logs).toContain('live2');
      expect(logs).toContain('live3');
    });

    it('should filter out empty lines', async () => {
      const historicalLogs = Buffer.from('line1\n\nline2\n   \nline3\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          // Empty stream
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toEqual(['line1', 'line2', 'line3']);
    });

    it('should handle incomplete lines in stream chunks', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\nline2');
          yield Buffer.from('_continued\nline3\n');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      expect(logs).toContain('historical');
      expect(logs).toContain('line1');
      expect(logs).toContain('line2_continued');
      expect(logs).toContain('line3');
    });

    it('should handle stream errors gracefully', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\n');
          const error = new Error('Stream error') as any;

          error.code = 'ECONNRESET';
          throw error;
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logs: string[] = [];

      for await (const line of service.getContainerLogs(containerId)) {
        logs.push(line);
      }

      // Should have yielded historical logs and line1 before stream error
      expect(logs).toContain('historical');
      expect(logs).toContain('line1');
    });

    it('should propagate non-connection errors from stream', async () => {
      const historicalLogs = Buffer.from('historical\n');
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('line1\n');
          throw new Error('Critical error');
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(historicalLogs).mockReturnValueOnce(mockStream as any);

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator
        }
      }).rejects.toThrow('Critical error');
    });

    it('should handle container inspection errors', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      const logsGenerator = service.getContainerLogs(containerId);

      await expect(async () => {
        for await (const _ of logsGenerator) {
          // Consume the generator to trigger the error
        }
      }).rejects.toThrow('Docker daemon error');
    });

    it('should call getContainer with correct containerId', async () => {
      const mockStream = {
        [Symbol.asyncIterator]: async function* () {
          // Empty stream
        },
      };

      mockContainer.inspect.mockResolvedValue({});
      mockContainer.logs.mockResolvedValueOnce(Buffer.from('')).mockReturnValueOnce(mockStream as any);

      const logsGenerator = service.getContainerLogs(containerId);

      for await (const _ of logsGenerator) {
        // Consume the generator
      }

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });
  });

  describe('sendCommandToContainer', () => {
    const containerId = 'test-container-id';
    const frame = (type: number, text: string): Buffer => {
      const payload = Buffer.from(text);
      const header = Buffer.alloc(8);

      header[0] = type;
      header.writeUInt32BE(payload.length, 4);

      return Buffer.concat([header, payload]);
    };

    beforeEach(() => {
      // Reset stream mock for each test
      const dataChunks: Buffer[] = [];

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          // Simulate data collection
          const testData = Buffer.from('test output\n');

          dataChunks.push(testData);
          setTimeout(() => callback(testData), 5);
        } else if (event === 'end' || event === 'close') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should execute a command without input and return output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const outputData = frame(1, 'test output');

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(outputData), 5);
        } else if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      const result = await service.sendCommandToContainer(containerId, 'ls');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
      expect(mockExec.start).toHaveBeenCalledWith({
        hijack: true,
        stdin: true,
      });
      expect(mockStream.write).not.toHaveBeenCalled();
      expect(mockStream.end).toHaveBeenCalled();
      expect(result).toBe('test output');
    });

    it('should fail and drop the stream once the output exceeds the cap', async () => {
      mockContainer.inspect.mockResolvedValue({});
      (mockStream as any).destroy = jest.fn();

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'x'.repeat(64))), 5);
          setTimeout(() => callback(frame(1, 'y'.repeat(64))), 6);
        } else if (event === 'end') {
          setTimeout(() => callback(), 20);
        }

        return mockStream;
      });

      await expect(
        service.sendCommandToContainer(containerId, 'cat big', undefined, false, { maxOutputBytes: 100 }),
      ).rejects.toThrow('Command output exceeded the limit of 100 bytes');
      expect((mockStream as any).destroy).toHaveBeenCalled();
      delete (mockStream as any).destroy;
    });

    it('should time out with the per-call timeout without echoing output', async () => {
      mockContainer.inspect.mockResolvedValue({});

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'secret-ish output')), 1);
        }

        return mockStream;
      });

      const error = await service
        .sendCommandToContainer(containerId, 'sleep 100', undefined, false, { timeoutMs: 20 })
        .catch((e: Error) => e);

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Command timed out after 20 ms');
    });

    it('should never debug-log the command arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const debugSpy = jest.spyOn((service as any).logger, 'debug').mockImplementation(() => undefined);

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(1, 'ok')), 1);
        } else if (event === 'end') {
          setTimeout(() => callback(), 2);
        }

        return mockStream;
      });

      await service.sendCommandToContainer(containerId, ['sh', '-c', "printf '%s' SECRETKEYMATERIAL | base64 -d"]);

      const logged = debugSpy.mock.calls.map((call) => String(call[0])).join('\n');

      expect(logged).toContain('sh (2 args)');
      expect(logged).not.toContain('SECRETKEYMATERIAL');
      debugSpy.mockRestore();
    });

    describe('output whitespace', () => {
      const runWithOutput = async (text: string, options?: { preserveLeadingWhitespace?: boolean }) => {
        mockContainer.inspect.mockResolvedValue({});
        const outputData = frame(1, text);

        mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
          if (event === 'data') {
            setTimeout(() => callback(outputData), 5);
          } else if (event === 'end') {
            setTimeout(() => callback(), 10);
          }

          return mockStream;
        });

        return service.sendCommandToContainer(containerId, 'git status --porcelain', undefined, false, options);
      };

      it('trims the output on both sides by default', async () => {
        await expect(runWithOutput(' M src/a.ts\n?? b.ts\n')).resolves.toBe('M src/a.ts\n?? b.ts');
      });

      // Porcelain status codes start with a space for unstaged changes (" M file").
      it('keeps leading whitespace when asked to', async () => {
        await expect(runWithOutput(' M src/a.ts\n?? b.ts\n', { preserveLeadingWhitespace: true })).resolves.toBe(
          ' M src/a.ts\n?? b.ts',
        );
      });
    });

    it('appends explicit env entries (e.g. a fixed root PATH) to the exec environment', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await service.sendCommandToContainer(containerId, ['mkdir', '-p', '/opt/x'], undefined, false, {
        user: '0',
        env: ['PATH=/usr/sbin:/usr/bin:/sbin:/bin'],
      });

      expect(mockContainer.exec).toHaveBeenCalledWith(
        expect.objectContaining({
          Cmd: ['mkdir', '-p', '/opt/x'],
          User: '0',
          Env: ['PATH=/usr/sbin:/usr/bin:/sbin:/bin'],
        }),
      );
    });

    it.each(['end', 'close', 'error'])(
      'decodes split 8-byte frames on %s without leaking payload lengths',
      async (completion) => {
        mockContainer.inspect.mockResolvedValue({});
        const listing = '.\n..\nagenstra\ndecabill\nforepath\nshared\n';
        const bytes = Buffer.concat([frame(1, listing), frame(2, 'diagnostic\n')]);

        mockStream.on = jest.fn((event: string, callback: (value?: Buffer | Error) => void) => {
          if (event === 'data') {
            setTimeout(() => {
              callback(bytes.subarray(0, 3));
              callback(bytes.subarray(3, 15));
              callback(bytes.subarray(15));
            }, 5);
          } else if (event === completion) {
            setTimeout(
              () => callback(completion === 'error' ? Object.assign(new Error('EPIPE'), { code: 'EPIPE' }) : undefined),
              10,
            );
          }

          return mockStream;
        });

        expect(await service.sendCommandToContainer(containerId, ['ls', '/app/apps'])).toBe(`${listing}diagnostic`);
      },
    );

    it('checks nonzero exec exit codes using decoded stderr', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockExec.inspect.mockResolvedValue({ ExitCode: 2 });
      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(frame(2, 'ls: Permission denied\n')), 5);
        } else if (event === 'end' || event === 'close') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, ['ls', '/app/apps'], undefined, true)).rejects.toThrow(
        'ls: Permission denied',
      );
    });

    it('rejects a truncated frame rather than returning corrupt filesystem output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const bytes = frame(1, 'apps\n');

      mockStream.on = jest.fn((event: string, callback: (chunk?: Buffer) => void) => {
        if (event === 'data') {
          setTimeout(() => callback(bytes.subarray(0, bytes.length - 1)), 5);
        } else if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow(
        'Incomplete Docker exec output frame',
      );
    });

    it('should execute a command with arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls -la /tmp');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should send string input as keystrokes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'echo hello');

      expect(mockStream.write).toHaveBeenCalledWith('echo hello\n');
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should send array of strings as multiple keystrokes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', ['cd /tmp', 'ls -la']);

      expect(mockStream.write).toHaveBeenCalledWith('cd /tmp\n');
      expect(mockStream.write).toHaveBeenCalledWith('ls -la\n');
      expect(mockStream.write).toHaveBeenCalledTimes(2);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should split multi-line string input into separate lines', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', '/plan\n\ntest message');

      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('test message\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle multi-line string with Windows line endings', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'line1\r\nline2\r\nline3');

      expect(mockStream.write).toHaveBeenCalledWith('line1\n');
      expect(mockStream.write).toHaveBeenCalledWith('line2\n');
      expect(mockStream.write).toHaveBeenCalledWith('line3\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle string ending with newline (creates empty last line)', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', 'echo hello\n');

      // When split, 'echo hello\n' becomes ['echo hello', '']
      // Each line gets a newline appended
      expect(mockStream.write).toHaveBeenCalledWith('echo hello\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledTimes(2);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should convert literal \\n strings to actual newlines and split', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test literal \n (backslash + n) that might come over websocket
      await service.sendCommandToContainer(containerId, 'bash', '/plan\\n\\ntest message');

      // Should convert \\n to \n, then split
      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('test message\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle array with literal \\n strings', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test array with literal \n strings
      await service.sendCommandToContainer(containerId, 'bash', ['line1\\nmore', 'line2']);

      // Should convert \\n to \n in each array element, then split each element
      expect(mockStream.write).toHaveBeenCalledWith('line1\n');
      expect(mockStream.write).toHaveBeenCalledWith('more\n');
      expect(mockStream.write).toHaveBeenCalledWith('line2\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle mixed literal \\n and actual newlines', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Test mix of literal \n and actual newlines
      await service.sendCommandToContainer(containerId, 'bash', '/plan\\n\nactual newline');

      // Should convert \\n to \n, then split by both
      expect(mockStream.write).toHaveBeenCalledWith('/plan\n');
      expect(mockStream.write).toHaveBeenCalledWith('\n');
      expect(mockStream.write).toHaveBeenCalledWith('actual newline\n');
      expect(mockStream.write).toHaveBeenCalledTimes(3);
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle empty input array', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'bash', []);

      expect(mockStream.write).not.toHaveBeenCalled();
      expect(mockStream.end).toHaveBeenCalled();
    });

    it('should handle container inspection errors', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Docker daemon error');
    });

    it('should handle exec creation errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockContainer.exec.mockRejectedValue(new Error('Exec creation failed'));

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Exec creation failed');
    });

    it('should handle stream start errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      mockExec.start.mockRejectedValue(new Error('Stream start failed'));

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Stream start failed');
    });

    it('should ignore EPIPE errors when closing stream and return output', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const outputData = frame(1, 'test output');
      const handlers: { [key: string]: Array<(arg?: unknown) => void> } = {};

      mockStream.on = jest.fn((event: string, callback: (error?: unknown, chunk?: Buffer) => void) => {
        if (!handlers[event]) {
          handlers[event] = [];
        }

        handlers[event].push(callback as (arg?: unknown) => void);

        // Simulate data event immediately if it's the data handler
        if (event === 'data') {
          setTimeout(() => {
            handlers['data']?.forEach((cb) => cb(outputData));
          }, 5);
        }

        // Simulate error event after data
        if (event === 'error') {
          setTimeout(() => {
            const error = new Error('EPIPE') as any;

            error.code = 'EPIPE';
            handlers['error']?.forEach((cb) => cb(error));
          }, 15);
        }

        // Simulate end event
        if (event === 'end') {
          setTimeout(() => {
            handlers['end']?.forEach((cb) => cb());
          }, 20);
        }

        // Simulate close event
        if (event === 'close') {
          setTimeout(() => {
            handlers['close']?.forEach((cb) => cb());
          }, 25);
        }

        return mockStream;
      });

      const result = await service.sendCommandToContainer(containerId, 'ls');

      expect(result).toBeTruthy();
      expect(result).toContain('test output');
    });

    it('should propagate non-EPIPE stream errors', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const streamError = new Error('Stream error') as any;

      streamError.code = 'ECONNREFUSED';
      mockStream.on = jest.fn((event: string, callback: (error?: unknown) => void) => {
        if (event === 'error') {
          setTimeout(() => callback(streamError), 10);
        }

        return mockStream;
      });

      await expect(service.sendCommandToContainer(containerId, 'ls')).rejects.toThrow('Stream error');
    });

    it('should call getContainer with correct containerId', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls');

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });

    it('should handle commands with multiple spaces', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls    -la   /tmp');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle commands with leading/trailing whitespace', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, '  ls -la  ');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle single-quoted arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git clone 'https://example.com/repo' /app");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'clone', 'https://example.com/repo', '/app'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle double-quoted arguments', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo "hello world"');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'hello world'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle escaped spaces', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'ls -la /tmp\\ with\\ spaces');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['ls', '-la', '/tmp with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle mixed single and double quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo \'single\' "double" mixed');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'single', 'double', 'mixed'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle escaped quotes inside double quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, 'echo "he said \\"hello\\""');

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'he said "hello"'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle single quotes with spaces inside', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git commit -m 'my commit message with spaces'");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'commit', '-m', 'my commit message with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should pass argv arrays through without re-parsing', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, ['sh', '-c', "cd '/app' && git add -- 'src/my file.ts'"]);

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', "cd '/app' && git add -- 'src/my file.ts'"],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle complex command with quotes and escaped characters', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // In single quotes, backslashes are literal, so 'key=value\ with\ spaces' stays as-is
      // For interpreted escapes, use double quotes or no quotes
      await service.sendCommandToContainer(
        containerId,
        'curl -X POST "https://api.example.com" -d "key=value\\ with\\ spaces"',
      );

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['curl', '-X', 'POST', 'https://api.example.com', '-d', 'key=value with spaces'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should handle the original issue: git clone with single-quoted URL', async () => {
      mockContainer.inspect.mockResolvedValue({});

      await service.sendCommandToContainer(containerId, "git clone 'https://url' /app");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['git', 'clone', 'https://url', '/app'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });

    it('should preserve backslashes literally inside single quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});

      // Single quotes preserve everything literally, including backslashes
      await service.sendCommandToContainer(containerId, "echo 'path\\with\\backslashes'");

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['echo', 'path\\with\\backslashes'],
        AttachStdin: true,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
      });
    });
  });

  describe('readFileFromContainer', () => {
    const containerId = 'test-container-id';
    const filePath = '/app/test-file.txt';

    beforeEach(() => {
      // Reset stream mock for each test
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        } else if (event === 'close') {
          setTimeout(() => callback(), 15);
        }

        return mockStream;
      });

      // Mock demuxStream to write to PassThrough streams
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        // Simulate data being written to stdout
        setTimeout(() => {
          stdout.write(Buffer.from('file content'));
          stdout.end();
          stderr.end();
        }, 5);
      });
    });

    it('should read file content successfully', async () => {
      mockContainer.inspect.mockResolvedValue({});

      const result = await service.readFileFromContainer(containerId, filePath);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', expect.stringContaining(`cat '${filePath.replace(/'/g, "'\\''")}'`)],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
      expect(mockExec.start).toHaveBeenCalledWith({
        hijack: true,
        stdin: false,
      });
      expect(mockContainer.modem.demuxStream).toHaveBeenCalled();
      expect(result).toBe('file content');
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.readFileFromContainer(containerId, filePath)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should handle file not found error from stderr', async () => {
      mockContainer.inspect.mockResolvedValue({});
      let endCallback: (() => void) | undefined;
      let closeCallback: (() => void) | undefined;

      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          endCallback = callback;
        } else if (event === 'close') {
          closeCallback = callback;
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        setTimeout(() => {
          stderr.write(Buffer.from('cat: /app/nonexistent.txt: No such file or directory'));
          stdout.end();
          stderr.end();

          if (endCallback) {
            endCallback();
          }

          if (closeCallback) {
            closeCallback();
          }
        }, 5);
      });

      await expect(service.readFileFromContainer(containerId, '/app/nonexistent.txt')).rejects.toThrow(
        /File not found/,
      );
    });

    it('should handle stderr output that is not an error', async () => {
      mockContainer.inspect.mockResolvedValue({});
      let endCallback: (() => void) | undefined;

      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          endCallback = callback;
        } else if (event === 'close') {
          setTimeout(() => callback(), 15);
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((stream, stdout, stderr) => {
        // Small delay to ensure event handlers are set up
        setTimeout(() => {
          // Write data to PassThrough streams (emits 'data' events synchronously)
          stdout.write(Buffer.from('file content'));
          stderr.write(Buffer.from('warning: some warning message'));
          // Use setImmediate to ensure data event handlers have processed before ending streams
          setImmediate(() => {
            // End the PassThrough streams after data has been processed
            stdout.end();
            stderr.end();
            // Trigger stream 'end' event after streams are ended
            setImmediate(() => {
              if (endCallback) {
                endCallback();
              }
            });
          });
        }, 5);
      });

      const result = await service.readFileFromContainer(containerId, filePath);

      // Should still return stdout content even if there's stderr
      expect(result).toBe('file content');
    });

    it('should escape file path with single quotes', async () => {
      mockContainer.inspect.mockResolvedValue({});
      const pathWithQuotes = "/app/file with 'quotes'.txt";

      await service.readFileFromContainer(containerId, pathWithQuotes);

      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', expect.stringContaining("cat '/app/file with '\\''quotes'\\''.txt'")],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
    });
  });

  describe('readFileBytesFromContainer', () => {
    const containerId = 'test-container-id';
    const filePath = '/app/image.png';

    function mockExecOutput(stdoutChunks: Buffer[], stderrText = ''): void {
      mockStream.on = jest.fn((event: string, callback: () => void) => {
        if (event === 'end') {
          setTimeout(() => callback(), 10);
        }

        return mockStream;
      });
      mockContainer.modem.demuxStream = jest.fn((_stream, stdout: PassThrough, stderr: PassThrough) => {
        setTimeout(() => {
          for (const chunk of stdoutChunks) {
            stdout.write(chunk);
          }

          if (stderrText) {
            stderr.write(Buffer.from(stderrText));
          }
        }, 5);
      });
    }

    beforeEach(() => {
      mockContainer.inspect.mockResolvedValue({});
    });

    it('reads binary bytes via cat argv as the requested non-root user', async () => {
      const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0d, 0x0a]);

      mockExecOutput([bytes.subarray(0, 3), bytes.subarray(3)]);

      const result = await service.readFileBytesFromContainer(containerId, filePath, {
        user: 'agenstra',
        maxBytes: 1024,
      });

      expect(result.equals(bytes)).toBe(true);
      expect(mockContainer.exec).toHaveBeenCalledWith(
        expect.objectContaining({
          Cmd: ['sh', '-c', expect.stringContaining('exec cat -- "$1"'), 'sh', filePath],
          AttachStdin: false,
          User: 'agenstra',
        }),
      );
      expect(mockContainer.getArchive).not.toHaveBeenCalled();
    });

    it('maps a missing file to NotFoundException', async () => {
      mockExecOutput([], `cat: ${filePath}: No such file or directory`);
      mockExec.inspect.mockResolvedValueOnce({ ExitCode: 1 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('surfaces other non-zero exits (e.g. permission denied) as errors', async () => {
      mockExecOutput([], `cat: ${filePath}: Permission denied`);
      mockExec.inspect.mockResolvedValueOnce({ ExitCode: 1 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(/Permission denied/);
    });

    it('waits for the exec exit code instead of treating a pending exit as success', async () => {
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
      mockExecOutput([], `cat: ${filePath}: Permission denied`);
      mockExec.inspect
        .mockResolvedValueOnce({ Running: true, ExitCode: null })
        .mockResolvedValueOnce({ Running: false, ExitCode: 1 });

      const pending = service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 });
      const assertion = expect(pending).rejects.toThrow(/Permission denied/);

      await jest.advanceTimersByTimeAsync(500);
      await assertion;
      expect(mockExec.inspect).toHaveBeenCalledTimes(2);
      jest.useRealTimers();
    });

    it('aborts when the file exceeds maxBytes', async () => {
      mockExecOutput([Buffer.alloc(6), Buffer.alloc(6)]);

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 10 }),
      ).rejects.toThrow(BadRequestException);
      expect((mockStream as NodeJS.ReadWriteStream & { destroy: jest.Mock }).destroy).toHaveBeenCalled();
    });

    it('throws NotFoundException when the container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(
        service.readFileBytesFromContainer(containerId, filePath, { user: 'agenstra', maxBytes: 1024 }),
      ).rejects.toThrow(NotFoundException);
      expect(mockContainer.exec).not.toHaveBeenCalled();
    });
  });

  describe('getContainerHomeDirectory', () => {
    const containerId = 'test-container-id';

    /**
     * Writes the exec output synchronously so it is buffered before the service attaches its listener and is
     * delivered on the next tick, always ahead of the mock stream's 10 ms `end`. A delayed write would race that
     * timer and intermittently resolve with empty output under load.
     */
    function mockHomeOutput(output: string): void {
      mockContainer.modem.demuxStream = jest.fn((_stream, stdout: PassThrough) => {
        stdout.write(Buffer.from(output));
        stdout.end();
      });
    }

    beforeEach(() => {
      mockContainer.inspect.mockResolvedValue({});
      mockHomeOutput('');
    });

    it('should return trimmed HOME from container exec output', async () => {
      mockHomeOutput('  /custom/home  ');

      const home = await service.getContainerHomeDirectory(containerId);

      expect(home).toBe('/custom/home');
      expect(mockContainer.exec).toHaveBeenCalledWith({
        Cmd: ['sh', '-c', 'printf %s "${HOME:-/home/agenstra}"'],
        AttachStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false,
        User: 'agenstra',
      });
    });

    it('should fall back to /home/agenstra when exec output is empty', async () => {
      mockHomeOutput('   ');

      const home = await service.getContainerHomeDirectory(containerId);

      expect(home).toBe('/home/agenstra');
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.getContainerHomeDirectory(containerId)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });
  });

  describe('resolveContainerHttpBaseUrl', () => {
    const containerId = 'container-http-1';

    beforeEach(() => {
      mockDocker.getContainer.mockReturnValue(mockContainer as any);
    });

    it('prefers AGENT_DOCKER_NETWORK IP over other networks and published ports', async () => {
      process.env.AGENT_DOCKER_NETWORK = 'agent-manager-network';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {
            '4096/tcp': [{ HostIp: '127.0.0.1', HostPort: '32768' }],
          },
          Networks: {
            'vnc-private': { IPAddress: '10.0.0.5' },
            'agent-manager-network': { IPAddress: '172.28.0.3' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe('http://172.28.0.3:4096');
    });

    it('uses published host port when AGENT_DOCKER_NETWORK is unset', async () => {
      delete process.env.AGENT_DOCKER_NETWORK;
      process.env.DOCKER_HOST_GATEWAY = 'host.docker.internal';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {
            '4096/tcp': [{ HostIp: '127.0.0.1', HostPort: '32768' }],
          },
          Networks: {
            bridge: { IPAddress: '172.17.0.2' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe(
        'http://host.docker.internal:32768',
      );
    });

    it('falls back to any network IP when preferred network has no address', async () => {
      process.env.AGENT_DOCKER_NETWORK = 'agent-manager-network';
      mockContainer.inspect.mockResolvedValue({
        NetworkSettings: {
          Ports: {},
          Networks: {
            'agent-manager-network': { IPAddress: '' },
            bridge: { IPAddress: '172.17.0.9' },
          },
        },
      });

      await expect(service.resolveContainerHttpBaseUrl(containerId, 4096)).resolves.toBe('http://172.17.0.9:4096');
    });
  });

  describe('getContainerStatus', () => {
    const containerId = 'test-container-id';

    it('should return running true when container is running', async () => {
      mockContainer.inspect.mockResolvedValue({ State: { Running: true } });

      const result = await service.getContainerStatus(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(result).toEqual({ running: true });
    });

    it('should return running false when container is stopped', async () => {
      mockContainer.inspect.mockResolvedValue({ State: { Running: false } });

      const result = await service.getContainerStatus(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(result).toEqual({ running: false });
    });

    it('should return running false when State is missing', async () => {
      mockContainer.inspect.mockResolvedValue({});

      const result = await service.getContainerStatus(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(result).toEqual({ running: false });
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.getContainerStatus(containerId)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
    });

    it('should propagate non-404 inspection errors', async () => {
      const error = new Error('Docker daemon error') as Error & { statusCode?: number };

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      await expect(service.getContainerStatus(containerId)).rejects.toThrow('Docker daemon error');
      expect(mockContainer.inspect).toHaveBeenCalled();
    });
  });

  describe('getContainerEnvironmentMap', () => {
    it('returns parsed environment variables as key-value map', async () => {
      mockContainer.inspect.mockResolvedValue({
        Config: {
          Env: ['FOO=bar', 'COMPLEX=a=b=c'],
        },
      });

      const result = await service.getContainerEnvironmentMap('test-container-id');

      expect(result).toEqual({ FOO: 'bar', COMPLEX: 'a=b=c' });
    });
  });

  describe('getContainerStats', () => {
    const containerId = 'test-container-id';

    beforeEach(() => {
      mockContainer.inspect.mockResolvedValue({});
    });

    it('should get container stats successfully', async () => {
      const mockStats: Docker.ContainerStats = {
        read: '2024-01-01T00:00:00.000000000Z',
        preread: '2024-01-01T00:00:00.000000000Z',
        pids_stats: { current: 1 },
        blkio_stats: {
          io_service_bytes_recursive: [],
          io_serviced_recursive: [],
          io_queue_recursive: [],
          io_service_time_recursive: [],
          io_wait_time_recursive: [],
          io_merged_recursive: [],
          io_time_recursive: [],
          sectors_recursive: [],
        },
        num_procs: 0,
        storage_stats: {},
        cpu_stats: {
          cpu_usage: {
            total_usage: 1000000000,
            percpu_usage: [1000000000],
            usage_in_kernelmode: 100000000,
            usage_in_usermode: 900000000,
          },
          system_cpu_usage: 2000000000,
          online_cpus: 1,
          throttling_data: {
            periods: 0,
            throttled_periods: 0,
            throttled_time: 0,
          },
        },
        precpu_stats: {
          cpu_usage: {
            total_usage: 0,
            percpu_usage: [],
            usage_in_kernelmode: 0,
            usage_in_usermode: 0,
          },
          system_cpu_usage: 0,
          online_cpus: 1,
          throttling_data: {
            periods: 0,
            throttled_periods: 0,
            throttled_time: 0,
          },
        },
        memory_stats: {
          usage: 1000000,
          max_usage: 2000000,
          failcnt: 0,
          limit: 2000000,
          stats: {
            total_pgmajfault: 0,
            cache: 0,
            mapped_file: 0,
            total_inactive_file: 0,
            pgpgout: 0,
            rss: 0,
            total_mapped_file: 0,
            writeback: 0,
            unevictable: 0,
            pgpgin: 0,
            total_active_file: 0,
            active_anon: 0,
            total_active_anon: 0,
            total_inactive_anon: 0,
            inactive_anon: 0,
            active_file: 0,
            inactive_file: 0,
            total_unevictable: 0,
            total_rss: 0,
            total_rss_huge: 0,
            total_writeback: 0,
            total_cache: 0,
            rss_huge: 0,
            total_pgpgin: 0,
            total_pgpgout: 0,
            total_pgfault: 0,
            pgfault: 0,
            pgmajfault: 0,
            hierarchical_memory_limit: 0,
          },
        },
        networks: {},
      };

      (mockContainer.stats as jest.Mock) = jest.fn((options, callback) => {
        callback(null, mockStats);
      });

      const result = await service.getContainerStats(containerId);

      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stats).toHaveBeenCalledWith({ stream: false }, expect.any(Function));
      expect(result).toEqual(mockStats);
    });

    it('should throw NotFoundException when container does not exist', async () => {
      mockContainer.inspect.mockRejectedValue({ statusCode: 404 });

      await expect(service.getContainerStats(containerId)).rejects.toThrow(NotFoundException);
      expect(mockContainer.inspect).toHaveBeenCalled();
      expect(mockContainer.stats).not.toHaveBeenCalled();
    });

    it('should handle stats errors', async () => {
      const statsError = new Error('Stats error');

      (mockContainer.stats as jest.Mock) = jest.fn((options, callback) => {
        callback(statsError, null);
      });

      await expect(service.getContainerStats(containerId)).rejects.toThrow('Stats error');
      expect(mockContainer.stats).toHaveBeenCalled();
    });

    it('should handle container inspection errors other than 404', async () => {
      const error = new Error('Docker daemon error') as any;

      error.statusCode = 500;
      mockContainer.inspect.mockRejectedValue(error);

      await expect(service.getContainerStats(containerId)).rejects.toThrow('Docker daemon error');
      expect(mockContainer.stats).not.toHaveBeenCalled();
    });

    it('should call getContainer with correct containerId', async () => {
      const mockStats: Docker.ContainerStats = {
        read: '2024-01-01T00:00:00.000000000Z',
        preread: '2024-01-01T00:00:00.000000000Z',
        pids_stats: { current: 1 },
        blkio_stats: {
          io_service_bytes_recursive: [],
          io_serviced_recursive: [],
          io_queue_recursive: [],
          io_service_time_recursive: [],
          io_wait_time_recursive: [],
          io_merged_recursive: [],
          io_time_recursive: [],
          sectors_recursive: [],
        },
        num_procs: 0,
        storage_stats: {},
        cpu_stats: {
          cpu_usage: {
            total_usage: 1000000000,
            percpu_usage: [1000000000],
            usage_in_kernelmode: 100000000,
            usage_in_usermode: 900000000,
          },
          system_cpu_usage: 2000000000,
          online_cpus: 1,
          throttling_data: {
            periods: 0,
            throttled_periods: 0,
            throttled_time: 0,
          },
        },
        precpu_stats: {
          cpu_usage: {
            total_usage: 0,
            percpu_usage: [],
            usage_in_kernelmode: 0,
            usage_in_usermode: 0,
          },
          system_cpu_usage: 0,
          online_cpus: 1,
          throttling_data: {
            periods: 0,
            throttled_periods: 0,
            throttled_time: 0,
          },
        },
        memory_stats: {
          usage: 1000000,
          max_usage: 2000000,
          failcnt: 0,
          limit: 2000000,
          stats: {
            total_pgmajfault: 0,
            cache: 0,
            mapped_file: 0,
            total_inactive_file: 0,
            pgpgout: 0,
            rss: 0,
            total_mapped_file: 0,
            writeback: 0,
            unevictable: 0,
            pgpgin: 0,
            total_active_file: 0,
            active_anon: 0,
            total_active_anon: 0,
            total_inactive_anon: 0,
            inactive_anon: 0,
            active_file: 0,
            inactive_file: 0,
            total_unevictable: 0,
            total_rss: 0,
            total_rss_huge: 0,
            total_writeback: 0,
            total_cache: 0,
            rss_huge: 0,
            total_pgpgin: 0,
            total_pgpgout: 0,
            total_pgfault: 0,
            pgfault: 0,
            pgmajfault: 0,
            hierarchical_memory_limit: 0,
          },
        },
        networks: {},
      };

      (mockContainer.stats as jest.Mock) = jest.fn((options, callback) => {
        callback(null, mockStats);
      });

      await service.getContainerStats(containerId);

      expect(mockDocker.getContainer).toHaveBeenCalledWith(containerId);
    });
  });

  describe('ensureImageExists', () => {
    beforeEach(() => {
      (mockDocker as any).modem = {
        followProgress: (_s: unknown, done: (err?: unknown) => void) => done(),
      };
      (mockDocker as any).pull = jest.fn((_image: string, cb: (err: unknown, stream: unknown) => void) => {
        cb(null, {});
      });
    });

    it('should not pull when image inspect succeeds', async () => {
      mockImage.inspect.mockResolvedValue({ Id: 'sha256:abc' });

      await service.ensureImageExists('node:22-alpine');

      expect(mockDocker.getImage).toHaveBeenCalledWith('node:22-alpine');
      expect(mockImage.inspect).toHaveBeenCalled();
      expect((mockDocker as any).pull).not.toHaveBeenCalled();
    });

    it('should pull when image inspect returns 404', async () => {
      mockImage.inspect.mockRejectedValue({ statusCode: 404 });

      await service.ensureImageExists('missing:image');

      expect(mockDocker.getImage).toHaveBeenCalledWith('missing:image');
      expect((mockDocker as any).pull).toHaveBeenCalledWith('missing:image', expect.any(Function));
    });

    it('should report aggregated pull progress through onProgress', async () => {
      mockImage.inspect.mockRejectedValue({ statusCode: 404 });
      (mockDocker as any).modem = {
        followProgress: (
          _s: unknown,
          done: (err?: unknown) => void,
          onEvent?: (event: Record<string, unknown>) => void,
        ) => {
          onEvent?.({ id: 'layer-a', status: 'Downloading', progressDetail: { current: 50, total: 100 } });
          onEvent?.({ id: 'layer-a', status: 'Download complete' });
          onEvent?.({ id: 'layer-a', status: 'Pull complete' });
          done();
        },
      };
      const onProgress = jest.fn();

      await service.ensureImageExists('missing:image', onProgress);

      const fractions = onProgress.mock.calls.map(([fraction]) => fraction as number);

      expect(fractions.length).toBeGreaterThan(0);
      expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
      expect(fractions.at(-1)).toBe(1);
    });

    it('should not fail the pull when the progress callback throws', async () => {
      mockImage.inspect.mockRejectedValue({ statusCode: 404 });
      (mockDocker as any).modem = {
        followProgress: (
          _s: unknown,
          done: (err?: unknown) => void,
          onEvent?: (event: Record<string, unknown>) => void,
        ) => {
          onEvent?.({ id: 'layer-a', status: 'Pull complete' });
          done();
        },
      };

      await expect(
        service.ensureImageExists('missing:image', () => {
          throw new Error('listener failure');
        }),
      ).resolves.toBeUndefined();
    });

    it('should rethrow when image inspect fails with a non-404 error', async () => {
      mockImage.inspect.mockRejectedValue({ statusCode: 500, message: 'server error' });

      await expect(service.ensureImageExists('node:22-alpine')).rejects.toEqual({
        statusCode: 500,
        message: 'server error',
      });
      expect((mockDocker as any).pull).not.toHaveBeenCalled();
    });
  });

  describe('egress guard topology', () => {
    let createdContainer: { id: string; start: jest.Mock; rename: jest.Mock; remove: jest.Mock; putArchive: jest.Mock };

    beforeEach(() => {
      createdContainer = {
        id: 'created-id',
        start: jest.fn().mockResolvedValue(undefined),
        rename: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        putArchive: jest.fn().mockResolvedValue(undefined),
      };
      (mockDocker as any).createContainer = jest.fn().mockResolvedValue(createdContainer);
      (mockDocker as any).listContainers = jest.fn();
      jest.spyOn(service, 'ensureImageExists').mockResolvedValue(undefined);
    });

    it('creates agents inside the guard namespace without ports and with dropped capabilities', async () => {
      await service.createContainer({
        image: 'worker:latest',
        ports: [{ containerPort: 4096, hostIp: '127.0.0.1' }],
        network: 'ignored-network',
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
      });

      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(args.ExposedPorts).toBeUndefined();
      expect(args.HostConfig.PortBindings).toBeUndefined();
      expect(args.HostConfig.NetworkMode).toBe('container:guard-1');
      expect(args.HostConfig.CapDrop).toEqual(['NET_ADMIN', 'NET_RAW']);
    });

    it('recreates an agent into the guard namespace (no ports / DNS / network reconnect)', async () => {
      mockContainer.inspect.mockResolvedValue({
        Id: 'agent-id',
        Name: '/agent',
        Image: 'worker:latest',
        State: { Running: true },
        Config: { Image: 'worker:latest', Env: ['A=1'], ExposedPorts: { '4096/tcp': {} }, Labels: {} },
        HostConfig: {
          NetworkMode: 'agent-net',
          PortBindings: { '4096/tcp': [{ HostIp: '127.0.0.1' }] },
          Dns: ['1.1.1.1'],
          ExtraHosts: ['host.docker.internal:host-gateway'],
          CapDrop: ['MKNOD'],
        },
        NetworkSettings: { Networks: { 'agent-net': { IPAddress: '172.18.0.4' } } },
        Mounts: [],
      });
      mockContainer.stop.mockResolvedValue(undefined);
      mockContainer.remove.mockResolvedValue(undefined);

      const result = await service.updateContainer('agent-id', {
        env: { HTTPS_PROXY: 'http://127.0.0.1:3128' },
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
      });
      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(result).toBe('created-id');
      expect(args.ExposedPorts).toBeUndefined();
      expect(args.Env).toEqual(['A=1', 'HTTPS_PROXY=http://127.0.0.1:3128']);
      expect(args.HostConfig).toEqual(
        expect.objectContaining({
          NetworkMode: 'container:guard-1',
          PortBindings: undefined,
          Dns: undefined,
          ExtraHosts: undefined,
          CapDrop: ['MKNOD', 'NET_ADMIN', 'NET_RAW'],
        }),
      );
      expect(mockNetwork.connect).not.toHaveBeenCalled();
      expect(createdContainer.start).toHaveBeenCalled();
    });

    it('keeps a joined agent in its namespace on later environment recreates', async () => {
      mockContainer.inspect.mockResolvedValue({
        Id: 'agent-id',
        Name: '/agent',
        Image: 'worker:latest',
        State: { Running: true },
        Config: { Image: 'worker:latest', Env: [], ExposedPorts: { '4096/tcp': {} }, Labels: {} },
        HostConfig: { NetworkMode: 'container:guard-1' },
        NetworkSettings: { Networks: {} },
        Mounts: [],
      });
      mockContainer.stop.mockResolvedValue(undefined);
      mockContainer.remove.mockResolvedValue(undefined);

      await service.updateContainer('agent-id', { env: { B: '2' } });

      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(args.HostConfig.NetworkMode).toBe('container:guard-1');
      expect(args.ExposedPorts).toBeUndefined();
    });

    it('resolves agent HTTP endpoints through the namespace owner', async () => {
      process.env.AGENT_DOCKER_NETWORK = 'agent-net';
      mockContainer.inspect
        .mockResolvedValueOnce({ HostConfig: { NetworkMode: 'container:guard-1' }, NetworkSettings: { Networks: {} } })
        .mockResolvedValueOnce({
          HostConfig: { NetworkMode: 'agent-net' },
          NetworkSettings: { Networks: { 'agent-net': { IPAddress: '172.18.0.9' } } },
        });

      await expect(service.resolveContainerHttpBaseUrl('agent-id', 4096)).resolves.toBe('http://172.18.0.9:4096');
      expect(mockDocker.getContainer).toHaveBeenLastCalledWith('guard-1');
    });

    it('creates hardened guard sidecars and publishes agent ports only without a network', async () => {
      await service.createEgressGuardContainer({
        name: 'agenstra-egress-a',
        image: 'guard:latest',
        labels: { 'io.agenstra.egress-guard': '1' },
        publishPorts: [4096, 6080],
        memoryBytes: 1024,
      });

      const args = (mockDocker as any).createContainer.mock.calls[0][0];

      expect(args).toEqual(
        expect.objectContaining({
          name: 'agenstra-egress-a',
          Image: 'guard:latest',
          Tty: true,
          Labels: { 'io.agenstra.egress-guard': '1' },
          ExposedPorts: { '4096/tcp': {}, '6080/tcp': {} },
        }),
      );
      expect(args.HostConfig).toEqual(
        expect.objectContaining({
          PortBindings: { '4096/tcp': [{ HostIp: '127.0.0.1' }], '6080/tcp': [{ HostIp: '127.0.0.1' }] },
          CapDrop: ['ALL'],
          CapAdd: expect.arrayContaining(['NET_ADMIN']),
          SecurityOpt: ['no-new-privileges'],
          Sysctls: { 'net.ipv6.conf.all.disable_ipv6': '1', 'net.ipv6.conf.default.disable_ipv6': '1' },
          Memory: 1024,
          RestartPolicy: { Name: 'unless-stopped' },
        }),
      );
      // NET_RAW only for iptables' ipset lookups (Git SSH sets); agents in the namespace drop it.
      expect(args.HostConfig.CapAdd).toEqual([
        'NET_ADMIN',
        'NET_RAW',
        'NET_BIND_SERVICE',
        'SETUID',
        'SETGID',
        'CHOWN',
        'DAC_OVERRIDE',
        'FOWNER',
        'KILL',
      ]);

      (mockDocker as any).createContainer.mockClear();
      await service.createEgressGuardContainer({
        name: 'g',
        image: 'guard',
        labels: {},
        network: 'agent-net',
        publishPorts: [4096],
      });
      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.NetworkMode).toBe('agent-net');
      expect((mockDocker as any).createContainer.mock.calls[0][0].HostConfig.PortBindings).toBeUndefined();
    });

    it('removes a guard that fails to start', async () => {
      createdContainer.start.mockRejectedValue(new Error('no NET_ADMIN'));

      await expect(service.createEgressGuardContainer({ name: 'g', image: 'guard', labels: {} })).rejects.toThrow(
        'no NET_ADMIN',
      );
      expect(createdContainer.remove).toHaveBeenCalledWith({ force: true });
    });

    it('uploads flat files as a tar archive', async () => {
      await service.putFilesIntoContainer('guard-1', '/var/lib/agenstra-egress/staged', [
        { name: 'squid.conf', content: 'http_port 3128\n' },
      ]);

      const [archive, options] = mockContainer.putArchive.mock.calls[0];

      expect(options).toEqual({ path: '/var/lib/agenstra-egress/staged' });
      expect(extractFirstFileFromTar(archive).toString('utf-8')).toBe('http_port 3128\n');
    });

    it('reads timestamped logs since a cursor (capped to the newest bytes)', async () => {
      mockContainer.logs.mockResolvedValue(Buffer.from('2026-01-01T00:00:00Z a\n2026-01-01T00:00:01Z b\n'));

      await expect(service.getContainerLogsSince('guard-1', 12.7, 26)).resolves.toBe('2026-01-01T00:00:01Z b\n');
      expect(mockContainer.logs).toHaveBeenCalledWith({
        stdout: true,
        stderr: true,
        timestamps: true,
        follow: false,
        since: 12,
      });
    });

    it('summarizes containers and returns null when missing', async () => {
      mockContainer.inspect.mockResolvedValueOnce({
        Id: 'full-id',
        State: { Running: true, StartedAt: '2026-01-01T00:00:00Z' },
        HostConfig: { NetworkMode: 'container:guard' },
        Config: { Labels: { a: 'b' } },
      });

      await expect(service.inspectContainerSummary('x')).resolves.toEqual({
        id: 'full-id',
        running: true,
        startedAt: new Date('2026-01-01T00:00:00Z'),
        networkMode: 'container:guard',
        labels: { a: 'b' },
      });

      mockContainer.inspect.mockRejectedValueOnce({ statusCode: 404 });
      await expect(service.inspectContainerSummary('x')).resolves.toBeNull();
    });

    it('lists containers by label', async () => {
      (mockDocker as any).listContainers.mockResolvedValue([{ Id: 'g1', Labels: { l: '1' }, Created: 10 }]);

      await expect(service.listContainersByLabel('l=1')).resolves.toEqual([
        { id: 'g1', labels: { l: '1' }, createdAt: new Date(10_000) },
      ]);
      expect((mockDocker as any).listContainers).toHaveBeenCalledWith({ all: true, filters: { label: ['l=1'] } });
    });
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
        (service as unknown as { hasRuntimeMismatch: (i: unknown, r: string) => boolean }).hasRuntimeMismatch(
          { HostConfig: { Runtime: 'runsc-systrap-hostnet' } },
          'runsc-systrap-hostnet',
        ),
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

        expect(
          (service as unknown as { hasRuntimeMismatch: (i: unknown, r: string) => boolean }).hasRuntimeMismatch(
            { HostConfig: { Runtime: 'runsc-kvm-hostnet' } },
            'runsc-kvm-hostnet',
          ),
        ).toBe(false);
      });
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
        (service.ensureImageExists as jest.Mock).mockRejectedValue(new Error('pull denied'));

        const result = await service.runIsolationProbe({ runtime: 'runc', image: 'worker:latest', timeoutMs: 10_000 });

        expect(result).toEqual(expect.objectContaining({ ok: false, reasonCode: 'E_PROBE_IMAGE_UNAVAILABLE' }));
        expect((mockDocker as any).createVolume).not.toHaveBeenCalled();
      });
    });
  });
});
