import { type ContainerServices, createContainerServices } from '../testing/container-services.testing';
import { createDockerDoubles, type DockerDoubles } from '../testing/docker-doubles.testing';

describe('ContainerImagesService', () => {
  let service: ContainerServices;
  let mockDocker: DockerDoubles['mockDocker'];
  let mockImage: DockerDoubles['mockImage'];

  beforeEach(async () => {
    const doubles = createDockerDoubles();

    ({ mockDocker, mockImage } = doubles);
    service = await createContainerServices(doubles.mockDocker);
  });

  afterEach(() => {
    jest.restoreAllMocks();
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
});
