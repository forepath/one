import { NotFoundException } from '@nestjs/common';

import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerLifecycleService', () => {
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
});
