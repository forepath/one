import { NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerUpdateService', () => {
  let service: ContainerServices;
  let mockContainer: DockerDoubles['mockContainer'];
  let mockDocker: DockerDoubles['mockDocker'];
  let mockVolume: DockerDoubles['mockVolume'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockContainer, mockDocker, mockVolume } = doubles);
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

    it('should report the recreate strategy for legacy containers', async () => {
      await expect(service.getEnvironmentApplyStrategy(containerId)).resolves.toBe('recreate');
    });
  });
});
